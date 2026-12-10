import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import { sql } from 'kysely';
import {
  externalLinkService,
  isLineupTba,
  localDate,
  matchConcert,
  resolveConcert,
  sourceRanks,
  validateListing,
  type ConcertListing,
  type ExtractedListing,
  type ListingFacts,
} from '@stagepoi/core';
import type { Db } from '@stagepoi/db';
import { readHtml } from './readers/html.ts';
import { readIcal } from './readers/ical.ts';
import { readJsonApi } from './readers/jsonapi.ts';
import { readJsonLd } from './readers/jsonld.ts';
import { readLlm } from './readers/llm.ts';
import { readNewsletter } from './readers/newsletter.ts';
import { readRss } from './readers/rss.ts';
import { classifyMusic, judgeSameConcert, withCost, type ConcertToJudge, type Judgement, type Model } from './llm.ts';
import { politeClient, decodeBody, responseOptOut } from './polite.ts';
import { importNewsletters, type NewsletterBucket } from './newsletters.ts';
import { deleteExpiredFetches, retireSource } from './retention.ts';
import { promoteVenueCandidates } from './venue-candidates.ts';

/** URL → response, like global `fetch`. Politeness, robots/TDM checks and conditional requests sit in front of it. */
export type Fetcher = (url: string, init: { headers: Record<string, string>; redirect: 'manual' }) => Promise<Response>;

/** What a reader sees of a Fetch. `timeZone` is the Venue's, for times the Source gives without one. */
export interface FetchInput {
  body: string;
  url?: string; // where the body came from, for links relative to it
  fetchedAt: Date;
  timeZone: string;
  config?: unknown; // the Source's reader config, e.g. a JSON API's field paths
}

/** A Source reader: a Fetch → candidate Listings (raw ListingFacts). Deterministic readers and the LLM extractor alike. */
export type Reader = (input: FetchInput) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

/**
 * The reader contract: Fetch → Listings, each validated and carrying its Extraction Status.
 * A Fetch the reader cannot read at all becomes one failed Listing, so one broken Source can't stop a run.
 */
export async function readListings(reader: Reader, input: FetchInput): Promise<ExtractedListing[]> {
  try {
    return (await reader(input)).map(validateListing);
  } catch (e) {
    return [{ status: 'failed', error: e instanceof Error ? e.message : String(e) }];
  }
}

export interface PipelineDeps {
  db: Db;
  fetcher: Fetcher;
  model?: Model; // for the LLM extractor and the is-music check; without one, both wait for a run that has one
  hostDelayMs?: number; // minimum gap between requests to one host
  bucket?: NewsletterBucket; // where the Email Worker stores newsletters; without one, they wait in R2
}

const readers: Partial<Record<string, Reader>> = { ical: readIcal, rss: readRss, json_ld: readJsonLd, json_api: readJsonApi, html: readHtml };
// The LLM gate (issue #12): only these formats' content goes to an LLM, an allow-list so a new format stays out until
// added here. Newsletters are private content, allowed through OpenRouter with ZDR only (docs/legal/openrouter.md).
export const llmFormats = ['ical', 'rss', 'json_ld', 'json_api', 'html', 'html_llm', 'newsletter'];
const llmReaders: Partial<Record<string, (model: Model) => Reader>> = { html_llm: readLlm, newsletter: readNewsletter };
/** The reader for a Source format; the LLM extractors only with a model. */
export const readerFor = (format: string, model?: Model) => (format in llmReaders ? model && llmReaders[format]!(model) : readers[format]);

/** A run's health at a glance (issue #9). */
export interface RunSummary {
  sources: Record<FetchOutcome['outcome'], number>; // `stored`: fetched with new content
  failures: FetchOutcome[]; // failed and blocked Sources, with why
  // `created` excludes failed ones; unclassified: all, not just this run's; unparsedTimeText: this run's Listings with time-like text the reader couldn't read (#47)
  listings: { created: number; failed: number; unclassified: number; unparsedTimeText: number };
  concerts: { new: number; updated: number; needingReview: number }; // needing review: all Concerts, not just this run's
  llmCostUsd: number;
}

// Each Concert's row as a hash, to tell new and changed Concerts apart after a run.
// shortcut: reads every Concert twice per run, and misses changes to Artists and Ticket Offers alone; add an updated_at column when that gets slow or matters.
const concertHashes = async (db: Db) =>
  new Map((await db.selectFrom('concert').select(['id', sql<string>`md5(concert::text)`.as('hash')]).execute()).map((c) => [c.id, c.hash]));

/** fetch → extract → dedupe, then deletes expired Fetches. One failing Source never stops the others. */
export async function runPipeline(deps: PipelineDeps): Promise<RunSummary> {
  const { db } = deps;
  const startedAt = new Date();
  const before = await concertHashes(db);
  const counted = deps.model && withCost(deps.model);
  const model = counted?.model;

  const outcomes = [...(await fetchSources(deps)), ...(deps.bucket ? await importNewsletters({ db, bucket: deps.bucket }) : [])];
  await extractFetches({ db, model });
  await classifyListings({ db, model });
  await dedupeListings({ db, model });
  await deleteExpiredFetches(deps);

  const after = await concertHashes(db);
  const listings = await db
    .selectFrom('listing')
    .innerJoin('fetch', 'fetch.id', 'listing.fetch_id')
    .where('fetch.extracted_at', '>=', startedAt)
    .select((eb) => [
      eb.fn.countAll<string>().filterWhere('listing.extraction_status', '!=', 'failed').as('created'),
      eb.fn.countAll<string>().filterWhere('listing.extraction_status', '=', 'failed').as('failed'),
      eb.fn.countAll<string>().filterWhere('listing.unparsed_time_text', '=', true).as('unparsedTimeText'),
    ])
    .executeTakeFirstOrThrow();
  const { needingReview } = await db
    .selectFrom('review_concerts')
    .select((eb) => eb.fn.countAll<string>().as('needingReview'))
    .executeTakeFirstOrThrow();
  const { unclassified } = await db
    .selectFrom('listing')
    .select((eb) => eb.fn.countAll<string>().as('unclassified'))
    .where('is_music', 'is', null)
    .where('extraction_status', '!=', 'failed')
    .executeTakeFirstOrThrow();
  const count = (outcome: FetchOutcome['outcome']) => outcomes.filter((o) => o.outcome === outcome).length;
  return {
    sources: { stored: count('stored'), unchanged: count('unchanged'), failed: count('failed'), blocked: count('blocked') },
    failures: outcomes.filter((o) => o.outcome === 'failed' || o.outcome === 'blocked'),
    listings: { created: Number(listings.created), failed: Number(listings.failed), unclassified: Number(unclassified), unparsedTimeText: Number(listings.unparsedTimeText) },
    concerts: {
      new: [...after.keys()].filter((id) => !before.has(id)).length,
      updated: [...after].filter(([id, hash]) => before.has(id) && before.get(id) !== hash).length,
      needingReview: Number(needingReview),
    },
    llmCostUsd: counted?.costUsd() ?? 0,
  };
}

export interface FetchOutcome {
  source: string; // slug
  outcome: 'stored' | 'unchanged' | 'blocked' | 'failed';
  error?: string;
}

/**
 * Fetches every active Source due today (or only `options.source`, for debugging) politely, and stores new
 * content as it arrived. Failures are stored as Fetches with their error. Returns one outcome per Source fetched.
 */
export async function fetchSources(
  { db, fetcher, hostDelayMs = 5000 }: PipelineDeps,
  options: { source?: string } = {},
): Promise<FetchOutcome[]> {
  const client = politeClient(fetcher, hostDelayMs);
  let query = db
    .selectFrom('source')
    .select(['id', 'slug', 'url', 'config'])
    .where('active', '=', true)
    .where('format', '!=', 'newsletter')
    // At most once per calendar day (UTC), so a daily cron that fires a little early or late still fetches.
    .where((eb) =>
      eb.or([
        eb('last_fetched_at', 'is', null),
        eb('last_fetched_at', '<', sql<Date>`date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`),
      ]),
    );
  if (options.source) query = query.where('slug', '=', options.source);

  const outcomes: FetchOutcome[] = [];
  for (const source of await query.execute()) {
    // Every attempt counts, whatever its outcome.
    await db.updateTable('source').set({ last_fetched_at: sql<Date>`now()` }).where('id', '=', source.id).execute();
    const pages = [await fetchPage(db, client, source, source.url)];
    // A Source whose Concerts sit on linked pages (issue #31) names the links to follow in its config.
    // shortcut: a Concert taken off the programme page is never refetched, so it isn't marked unconfirmed (refreshConcert compares a page only with its own later Fetches); record each run's followed links if dropped Concerts go unnoticed.
    const follow = (source.config as { follow?: string } | null)?.follow;
    if (follow && pages[0]!.body !== undefined) {
      // An opt-out on any page retires the whole Source (docs/legal/tdm-text-and-data-mining.md), so `blocked` stops here.
      const links = followedLinks(pages[0]!.body, follow, source.url);
      if (!links.length) pages.push({ outcome: 'failed', error: `follow selector ${follow} matched no links` });
      for (const link of links) {
        const page = await fetchPage(db, client, source, link);
        pages.push(page.error ? { ...page, error: `${link}: ${page.error}` } : page);
        if (page.outcome === 'blocked') break;
      }
    }
    // The Source's outcome is its worst page's, with every such page's error.
    const outcome = (['blocked', 'failed', 'stored', 'unchanged'] as const).find((o) => pages.some((p) => p.outcome === o))!;
    const error = pages.flatMap((p) => (p.outcome === outcome && p.error ? [p.error] : [])).join('; ');
    outcomes.push(error ? { source: source.slug, outcome, error } : { source: source.slug, outcome });
  }
  return outcomes;
}

// Founder's call (issue #31): the once-a-day limit counts the Source, so this many followed pages ride along with it.
const MAX_FOLLOWED_PAGES = 100;
const site = (u: URL) => u.hostname.replace(/^www\./, '');

/** The links a programme page's `follow` selector matches on its own site (www. or not), each once. */
function followedLinks(body: string, follow: string, base: string): string[] {
  const $ = cheerio.load(body);
  const urls = $(follow)
    .toArray()
    .map((el) => URL.parse($(el).attr('href') ?? '', base))
    // Other sites (ticket shops, socials) are other Sources with their own terms.
    .filter((u) => u && site(u) === site(new URL(base)))
    .map((u) => {
      u!.hash = ''; // `#tickets` is the same page
      return u!.href;
    });
  return [...new Set(urls)].slice(0, MAX_FOLLOWED_PAGES);
}

type PageOutcome = Pick<FetchOutcome, 'outcome' | 'error'> & { body?: string }; // `body`: the page's content, stored or unchanged

/** Fetches one page of a Source politely and stores it as its own Fetch, unless unchanged. Failures are stored with their error. */
async function fetchPage(
  db: Db,
  client: ReturnType<typeof politeClient>,
  source: { id: string; slug: string },
  url: string,
): Promise<PageOutcome> {
  const base = { source_id: source.id, url };
  const fail = async (error: string): Promise<PageOutcome> => {
    await db.insertInto('fetch').values({ ...base, error }).execute();
    return { outcome: 'failed', error };
  };
  // After an opt-out we may neither keep this Source's Fetches nor fetch it again
  // (docs/legal/tdm-text-and-data-mining.md), so the Source is retired until the founder un-retires it.
  const block = async (reason: string): Promise<PageOutcome> => {
    await db.transaction().execute(async (tx) => {
      await retireSource({ db: tx }, source.slug);
      await tx.insertInto('fetch').values({ ...base, error: `blocked: ${reason}` }).execute();
    });
    return { outcome: 'blocked', error: reason };
  };

  let res: Response, body: string, latest: { headers: unknown; content_hash: string | null; body: string | null } | undefined;
  try {
    // Conditional request against this page's latest stored Fetch; unchanged content is neither stored nor re-extracted.
    // Retention keeps this Fetch (deleteExpiredFetches).
    latest = await db
      .selectFrom('fetch')
      .select(['headers', 'content_hash', 'body'])
      .where('source_id', '=', source.id)
      .where('url', '=', url)
      .where('error', 'is', null)
      .orderBy('fetched_at', 'desc')
      .executeTakeFirst();
    const validators = (latest?.headers ?? {}) as Record<string, string>;
    const page = await client.page(url, {
      ...(validators.etag && { 'if-none-match': validators.etag }),
      ...(validators['last-modified'] && { 'if-modified-since': validators['last-modified'] }),
    });
    if ('reserved' in page) return await block(page.reserved);
    res = page.res;
    body = await decodeBody(res);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }

  const reservedHere = responseOptOut(res, body);
  if (reservedHere) return block(reservedHere);
  const contentHash = createHash('sha256').update(body).digest('hex');
  if (res.status === 304) return { outcome: 'unchanged', body: latest?.body ?? undefined };
  if (res.ok && contentHash === latest?.content_hash) return { outcome: 'unchanged', body };
  // A non-2xx response is stored too: its body helps debugging.
  await db
    .insertInto('fetch')
    .values({
      ...base,
      status: res.status,
      headers: Object.fromEntries(res.headers),
      content_type: res.headers.get('content-type'),
      body,
      content_hash: contentHash,
      error: res.ok ? null : `HTTP ${res.status}`,
    })
    .execute();
  return res.ok ? { outcome: 'stored', body } : { outcome: 'failed', error: `HTTP ${res.status}` };
}

const fetchesToRead = (db: Db) =>
  db
    .selectFrom('fetch')
    .innerJoin('source', 'source.id', 'fetch.source_id')
    .innerJoin('venue', 'venue.id', 'source.venue_id')
    .innerJoin('city', 'city.id', 'venue.city_id')
    .select(['fetch.id', 'fetch.body', 'fetch.url', 'fetch.fetched_at', 'fetch.source_id', 'source.format', 'source.language', 'source.licence_class', 'source.config', 'city.time_zone'])
    .where('fetch.error', 'is', null);
type FetchToRead = Awaited<ReturnType<ReturnType<typeof fetchesToRead>['execute']>>[number];

/** Turns successful Fetches that haven't been extracted yet into Listings. */
export async function extractFetches({ db, model }: Pick<PipelineDeps, 'db' | 'model'>): Promise<void> {
  for (const f of await fetchesToRead(db).where('fetch.extracted_at', 'is', null).execute()) await extractFetch(db, f, model);
}

/**
 * Re-runs extraction on stored Fetches of one Source and/or those with failed Listings, after a reader or
 * config fix, then dedupes. Each Fetch's Listings are replaced; Concerts are never deleted.
 */
export async function reextractFetches({ db, model }: Pick<PipelineDeps, 'db' | 'model'>, options: { source?: string; failed?: boolean }): Promise<void> {
  let query = fetchesToRead(db);
  if (options.source) query = query.where('source.slug', '=', options.source);
  if (options.failed) {
    query = query.where(({ exists, selectFrom }) =>
      exists(selectFrom('listing').whereRef('listing.fetch_id', '=', 'fetch.id').where('listing.extraction_status', '=', 'failed')),
    );
  }
  for (const f of await query.execute()) await extractFetch(db, f, model);
  await classifyListings({ db, model });
  await dedupeListings({ db, model });
}

/** Reads one Fetch into Listings, replacing any it had. A replaced Listing's Concert passes to its successor with the same source key. */
async function extractFetch(db: Db, f: FetchToRead, model?: Model): Promise<void> {
  const reader = readerFor(f.format, model);
  if (!reader || f.body === null) return; // no reader for this format yet, or the LLM extractor without a model

  const listings = await readListings(reader, { body: f.body, url: f.url, fetchedAt: f.fetched_at, timeZone: f.time_zone, config: f.config });
  await db.transaction().execute(async (tx) => {
    const replaced = await tx.deleteFrom('listing').where('fetch_id', '=', f.id).returning(['source_key', 'concert_id']).execute();
    // A Listing whose source key changed finds its old Concert again through the identity rule in dedupe.
    const concertOf = new Map(replaced.filter((r) => r.concert_id).map((r) => [r.source_key, r.concert_id!]));

    for (const l of listings) {
      if (l.status === 'failed') {
        await tx.insertInto('listing').values({ fetch_id: f.id, extraction_status: l.status, extraction_error: l.error, source_key: l.sourceKey ?? null }).execute();
        continue;
      }
      const { facts } = l;
      const concertId = facts.isMusic === false ? null : (concertOf.get(facts.sourceKey) ?? null);
      await tx
        .insertInto('listing')
        .values({
          fetch_id: f.id,
          concert_id: concertId,
          // A Listing rejoining its Concert replaces one already judged music, so it needn't be asked again.
          is_music: facts.isMusic ?? (concertId ? true : null),
          extraction_status: l.status,
          extraction_error: l.status === 'partial' ? l.error : null,
          source_key: facts.sourceKey,
          title: facts.title,
          local_date: facts.localDate ?? localDate(facts.startAt!, f.time_zone), // ListingFacts needs one of them
          start_at: facts.startAt ?? null,
          end_at: facts.endAt ?? null,
          doors_at: facts.doorsAt ?? null,
          source_url: facts.sourceUrl ?? null,
          poster_url: facts.posterUrl ?? null,
          description: facts.description ?? null,
          place_description: facts.placeDescription ?? null,
          latitude: facts.latitude ?? null,
          longitude: facts.longitude ?? null,
          artists: JSON.stringify(facts.artists),
          ticket_offers: JSON.stringify(facts.ticketOffers),
          source_tags: JSON.stringify(facts.sourceTags.map((t) => ({ ...t, language: f.language }))),
          unparsed_time_text: facts.unparsedTimeText ?? false,
        })
        .execute();
      // A rejoined Listing skips dedupe, so its Artists are linked here; a reader fix may have found new ones.
      if (concertId) await linkArtists(tx, concertId, facts.artists, { source_id: f.source_id, licence_class: f.licence_class });
    }
    for (const id of new Set(concertOf.values())) await refreshConcert(tx, id);
    await tx.updateTable('fetch').set({ extracted_at: new Date() }).where('id', '=', f.id).execute();
  });
}

/**
 * Asks the model whether each unclassified Listing is music, one call per Fetch. A failed call leaves its Listings
 * unclassified and so out of Concerts, until a later run classifies them.
 */
export async function classifyListings({ db, model }: Pick<PipelineDeps, 'db' | 'model'>): Promise<void> {
  if (!model) return;
  const listings = await db
    .selectFrom('listing')
    .innerJoin('fetch', 'fetch.id', 'listing.fetch_id')
    .innerJoin('source', 'source.id', 'fetch.source_id')
    .select(['listing.id', 'listing.fetch_id', 'listing.title', 'listing.artists', 'listing.source_tags', 'listing.description'])
    .where('listing.is_music', 'is', null)
    .where('listing.extraction_status', '!=', 'failed')
    .where('source.format', 'in', llmFormats)
    .orderBy('listing.fetch_id')
    .orderBy('listing.id')
    .execute();
  for (const batch of Object.values(Object.groupBy(listings, (l) => l.fetch_id))) {
    let verdicts: boolean[];
    try {
      verdicts = await classifyMusic(
        model,
        batch!.map((l) => ({
          title: l.title!, // stored Listings that didn't fail always carry one (ListingFacts)
          artists: (l.artists as ListingFacts['artists']).map((a) => a.name),
          tags: (l.source_tags as ListingFacts['sourceTags']).map((t) => t.value),
          ...(l.description && { description: l.description }),
        })),
      );
    } catch {
      continue; // the run summary counts what's still unclassified
    }
    for (const [i, l] of batch!.entries()) await db.updateTable('listing').set({ is_music: verdicts[i]! }).where('id', '=', l.id).execute();
  }
}

/**
 * Merges new Listings into Concerts. A Listing joins the Concert of an earlier Listing with the same Source and
 * source key, else the Concert the identity rule matches (`matchConcert`), else a new Concert. A pair the rule
 * can't decide gets a new Concert, recorded with its look-alikes for the LLM judge (`judgePairs`, given a model).
 * Each touched Concert is then re-resolved from its Listings.
 */
export async function dedupeListings({ db, model }: Pick<PipelineDeps, 'db' | 'model'>): Promise<void> {
  const moved = await promoteVenueCandidates(db);
  const listings = await db
    .selectFrom('listing')
    .innerJoin('fetch', 'fetch.id', 'listing.fetch_id')
    .innerJoin('source', 'source.id', 'fetch.source_id')
    .innerJoin('venue', 'venue.id', 'source.venue_id')
    .innerJoin('city', 'city.id', 'venue.city_id')
    // A Listing at a spot that became a Venue belongs to that Venue, not the Unlisted Venue.
    .leftJoin('venue_candidate as promoted', (join) =>
      join.on(sql<boolean>`venue.is_unlisted AND promoted.city_id = venue.city_id AND promoted.place_key = place_key(listing.place_description)`),
    )
    .select([
      'listing.id',
      'listing.fetch_id',
      'listing.source_key',
      'listing.title',
      'listing.local_date',
      'listing.start_at',
      'listing.end_at',
      'listing.source_url',
      'listing.artists',
      'fetch.source_id',
      'fetch.fetched_at',
      sql<string>`coalesce(promoted.venue_id, source.venue_id)`.as('venue_id'),
      sql<boolean>`venue.is_unlisted AND promoted.venue_id IS NULL`.as('unlisted'),
      'listing.place_description',
      'source.licence_class',
      'city.time_zone',
    ])
    .where('listing.extraction_status', 'in', ['ok', 'partial'])
    .where('listing.is_music', '=', true) // town events, and Listings not classified yet, never become Concerts
    .where('listing.concert_id', 'is', null)
    // Higher-ranked Sources first, so the others match against their Concerts; the rest only makes the order stable.
    .orderBy(sql`array_position(${sourceRanks}::text[], source.source_rank)`)
    .orderBy('fetch.fetched_at')
    .orderBy('listing.start_at')
    .orderBy('listing.source_key')
    .execute();

  for (const l of listings) {
    await db.transaction().execute(async (tx) => {
      const artists = l.artists as ListingFacts['artists'];
      const sameKey = await tx
        .selectFrom('listing')
        .innerJoin('fetch', 'fetch.id', 'listing.fetch_id')
        .innerJoin('concert', 'concert.id', 'listing.concert_id')
        .select('listing.concert_id')
        .where('fetch.source_id', '=', l.source_id)
        .where('listing.source_key', '=', l.source_key)
        // A key's Concert that was already over when this Fetch was made is an earlier night of a series, not a moved date.
        .where((eb) =>
          eb.or([eb('concert.local_date', '=', l.local_date!), eb('concert.local_date', '>=', localDate(l.fetched_at, l.time_zone))]),
        )
        .orderBy('fetch.fetched_at', 'desc')
        .executeTakeFirst();

      let concertId = sameKey?.concert_id ?? null;
      let unclear: string[] = [];
      if (!concertId) {
        const candidates = await tx
          .selectFrom('concert')
          .select([
            'concert.id',
            'concert.title',
            'concert.start_at as startAt',
            sql<string[]>`array(SELECT a.name FROM concert_artist ca JOIN artist a ON a.id = ca.artist_id WHERE ca.concert_id = concert.id)`.as('artists'),
          ])
          .where('concert.venue_id', '=', l.venue_id)
          .where('concert.local_date', '=', l.local_date!) // stored Listings always carry it (ListingFacts)
          .where('concert.merged_into', 'is', null)
          // The Unlisted Venue holds many spots: only a Concert at the same one can be the same Concert.
          .$if(l.unlisted, (qb) => qb.where(sql<boolean>`place_key(concert.place_description) IS NOT DISTINCT FROM place_key(${l.place_description})`))
          // The Source lists a Concert once per Fetch, so one already holding a Listing of this Fetch is another Concert.
          .where(({ not, exists, selectFrom }) =>
            not(exists(selectFrom('listing').select('listing.id').whereRef('listing.concert_id', '=', 'concert.id').where('listing.fetch_id', '=', l.fetch_id))),
          )
          .execute();
        const found = matchConcert({ title: l.title!, startAt: l.start_at, artists: artists.map((a) => a.name) }, candidates); // stored Listings always carry a title (ListingFacts)
        if (found && 'match' in found) concertId = found.match;
        else unclear = found?.unclear ?? [];
      }
      concertId ??= (
        await tx
          .insertInto('concert')
          // stored Listings always carry title and local date (ListingFacts); refreshConcert sets the rest
          .values({ venue_id: l.venue_id, title: l.title!, local_date: l.local_date!, time_zone: l.time_zone, source_id: l.source_id, licence_class: l.licence_class })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
      for (const other of unclear) await tx.insertInto('concert_pair').values({ concert_id: concertId, other_concert_id: other }).execute();

      await tx.updateTable('listing').set({ concert_id: concertId }).where('id', '=', l.id).execute();
      await linkArtists(tx, concertId, artists, { source_id: l.source_id, licence_class: l.licence_class });
      for (const id of [concertId, ...unclear]) await refreshConcert(tx, id);
    });
  }
  const judgedConcerts = model ? await judgePairs(db, model) : [];
  // A Concert dropped from a fresh Fetch gains no Listing, so every Concert that isn't over is looked at again.
  // shortcut: refreshes all upcoming Concerts each run; restrict to the Sources fetched this run once that gets slow.
  const upcoming = await db.selectFrom('concert').select('id').where(sql<boolean>`local_date >= (now() AT TIME ZONE time_zone)::date`).execute();
  for (const id of new Set([...moved, ...judgedConcerts, ...upcoming.map((c) => c.id)])) await refreshConcert(db, id);
}

/**
 * Asks the LLM judge about each pair the identity rule left undecided. "same" merges the later Concert into the
 * earlier one; "different" clears the pair; "unsure" leaves both Concerts in review with the judge's reason.
 * A pair the founder has decided on either Concert of is left to them. Returns the Concerts judged.
 * shortcut: a pair is judged once, so "unsure" stays for review even when later Listings would settle it; re-ask on new Listings if review fills up with them.
 * shortcut: a pair with a Listing outside the LLM gate, or whose call fails, is retried every run and reads "waiting for the LLM judge"; cap retries if that costs.
 */
async function judgePairs(db: Db, model: Model): Promise<string[]> {
  const pairs = await db
    .selectFrom('concert_pair')
    .innerJoin('concert as a', 'a.id', 'concert_pair.concert_id')
    .innerJoin('concert as b', 'b.id', 'concert_pair.other_concert_id')
    .select(['concert_pair.concert_id', 'concert_pair.other_concert_id'])
    .where('concert_pair.judgement', 'is', null)
    .where('a.merged_into', 'is', null)
    .where('b.merged_into', 'is', null)
    .where('a.review_decision', 'is', null)
    .where('b.review_decision', 'is', null)
    .orderBy(['concert_pair.concert_id', 'concert_pair.other_concert_id'])
    .execute();
  const judged: string[] = [];
  for (const { concert_id, other_concert_id } of pairs) {
    // A Concert merged earlier in this loop has no Listings left, so its pairs are skipped.
    const [a, b] = [await concertToJudge(db, concert_id), await concertToJudge(db, other_concert_id)];
    if (!a || !b) continue;
    let judgement: Judgement;
    try {
      judgement = await judgeSameConcert(model, a, b);
    } catch {
      continue;
    }
    await db.transaction().execute(async (tx) => {
      await tx
        .updateTable('concert_pair')
        .set({ judgement: judgement.verdict, judgement_reason: judgement.reason })
        .where('concert_id', '=', concert_id)
        .where('other_concert_id', '=', other_concert_id)
        .execute();
      if (judgement.verdict !== 'same') return;
      // The pair's first Concert is the one dedupe made for the look-alike, so the earlier one keeps the Listings.
      await tx.updateTable('listing').set({ concert_id: other_concert_id }).where('concert_id', '=', concert_id).execute();
      await tx
        .insertInto('concert_artist')
        .columns(['concert_id', 'artist_id', 'source_id', 'licence_class'])
        .expression((eb) =>
          eb.selectFrom('concert_artist').select([sql<string>`${other_concert_id}::uuid`.as('concert_id'), 'artist_id', 'source_id', 'licence_class']).where('concert_id', '=', concert_id),
        )
        .onConflict((oc) => oc.doNothing())
        .execute();
      // Never deleted (spec #1): it stays as a rejected pointer, with no Listings for refreshConcert to resolve.
      await tx
        .updateTable('concert')
        .set({ merged_into: other_concert_id, auto_review_status: 'rejected', review_reasons: [`the same Concert as another one, says the LLM judge: ${judgement.reason}`] })
        .where('id', '=', concert_id)
        .execute();
      // Pointers to it now point at the Concert that holds its Listings, so a stable ID is one hop away.
      await tx.updateTable('concert').set({ merged_into: other_concert_id }).where('merged_into', '=', concert_id).execute();
      // Its Listing was one Concert, so its other look-alikes are different ones.
      await tx
        .updateTable('concert_pair')
        .set({ judgement: 'different', judgement_reason: 'its look-alike was judged the same Concert' })
        .where('concert_id', '=', concert_id)
        .where('other_concert_id', '!=', other_concert_id)
        .where((eb) => eb.or([eb('judgement', 'is', null), eb('judgement', '=', 'unsure')]))
        .execute();
      // A later Listing's look-alike it was is now the Concert it merged into, asked about on the next run.
      // shortcut: the merged pair isn't checked against the identity rule again; re-run matchConcert if odd pairs show up.
      await tx
        .insertInto('concert_pair')
        .columns(['concert_id', 'other_concert_id'])
        .expression((eb) =>
          eb.selectFrom('concert_pair').select(['concert_id', sql<string>`${other_concert_id}::uuid`.as('other_concert_id')]).where('other_concert_id', '=', concert_id).where('concert_id', '!=', other_concert_id),
        )
        .onConflict((oc) => oc.doNothing())
        .execute();
    });
    const others = await db.selectFrom('concert_pair').select('other_concert_id').where('concert_id', '=', concert_id).execute();
    judged.push(concert_id, other_concert_id, ...others.map((p) => p.other_concert_id));
  }
  return judged;
}

/** Each Source's latest Listing of a Concert, as the judge sees it; undefined when it has none, or one outside the LLM gate. */
async function concertToJudge(db: Db, concertId: string): Promise<ConcertToJudge | undefined> {
  const listings = await db
    .selectFrom('listing')
    .innerJoin('fetch', 'fetch.id', 'listing.fetch_id')
    .innerJoin('source', 'source.id', 'fetch.source_id')
    .innerJoin('concert', 'concert.id', 'listing.concert_id')
    .distinctOn('fetch.source_id')
    .select(['source.format', 'listing.title', 'listing.start_at', 'listing.artists', 'listing.description', 'concert.time_zone'])
    .where('listing.concert_id', '=', concertId)
    .orderBy('fetch.source_id')
    .orderBy('fetch.fetched_at', 'desc')
    .execute();
  if (!listings.length || listings.some((l) => !llmFormats.includes(l.format))) return undefined;
  const wallClock = (at: Date, timeZone: string) => new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(at);
  return {
    listings: listings.map((l) => ({
      title: l.title!, // joined Listings always carry one (ListingFacts)
      ...(l.start_at && { start: wallClock(l.start_at, l.time_zone) }),
      artists: (l.artists as ListingFacts['artists']).map((a) => a.name),
      ...(l.description && { description: l.description }),
    })),
  };
}

/**
 * Updates a Concert from each Source's latest Listing of it: facts by Source Rank, Ticket Offers and Review Status.
 * A Concert whose Listings are all gone (an opted-out Source) keeps its last facts.
 */
async function refreshConcert(db: Db, concertId: string): Promise<void> {
  const listings = await db
    .selectFrom('listing')
    .innerJoin('fetch', 'fetch.id', 'listing.fetch_id')
    .innerJoin('source', 'source.id', 'fetch.source_id')
    .innerJoin('concert', 'concert.id', 'listing.concert_id')
    .innerJoin('venue', 'venue.id', 'concert.venue_id')
    .distinctOn('fetch.source_id')
    .select([
      'fetch.source_id as sourceId',
      'source.source_rank as sourceRank',
      'source.licence_class as licenceClass',
      'fetch.fetched_at as fetchedAt',
      'listing.extraction_status as extractionStatus',
      'listing.title',
      'listing.local_date as localDate',
      'listing.start_at as startAt',
      'listing.end_at as endAt',
      'listing.doors_at as doorsAt',
      'listing.source_url as sourceUrl',
      'listing.place_description as placeDescription',
      'listing.latitude',
      'listing.longitude',
      'venue.is_unlisted as unlistedVenue',
      'listing.ticket_offers as ticketOffers',
      'listing.artists',
      // The latest readable Fetch of the same page is newer, lacks this Listing's key, and was made before the Concert started
      // (its day, if all-day): feeds often take tonight's show down once it starts. An empty Fetch, or one with a Listing
      // that failed without a key, says nothing about single Concerts.
      sql<boolean>`coalesce((
        SELECT later.fetched_at > "fetch".fetched_at
          AND CASE WHEN concert.start_at IS NULL THEN (later.fetched_at AT TIME ZONE concert.time_zone)::date <= concert.local_date
                   ELSE later.fetched_at < concert.start_at END
          AND NOT EXISTS (SELECT FROM listing same WHERE same.fetch_id = later.id AND same.source_key = listing.source_key)
        FROM "fetch" later
        WHERE later.source_id = "fetch".source_id AND later.url = "fetch".url
          AND EXISTS (SELECT FROM listing l WHERE l.fetch_id = later.id AND l.extraction_status <> 'failed')
          AND NOT EXISTS (SELECT FROM listing l WHERE l.fetch_id = later.id AND l.source_key IS NULL)
        ORDER BY later.fetched_at DESC LIMIT 1
      ), false)`.as('dropped'),
    ])
    .where('listing.concert_id', '=', concertId)
    .orderBy('fetch.source_id')
    .orderBy('fetch.fetched_at', 'desc')
    .execute();
  if (!listings.length) return;

  // A look-alike still open: not judged yet, or the judge was unsure. One merged away is settled.
  const pair = await db
    .selectFrom('concert_pair')
    .innerJoin('concert as a', 'a.id', 'concert_pair.concert_id')
    .innerJoin('concert as b', 'b.id', 'concert_pair.other_concert_id')
    .select('concert_pair.judgement_reason as judgeReason')
    .where((eb) => eb.or([eb('concert_pair.concert_id', '=', concertId), eb('concert_pair.other_concert_id', '=', concertId)]))
    .where((eb) => eb.or([eb('concert_pair.judgement', 'is', null), eb('concert_pair.judgement', '=', 'unsure')]))
    .where('a.merged_into', 'is', null)
    .where('b.merged_into', 'is', null)
    .orderBy('concert_pair.judgement', 'desc') // nulls first: waiting for the judge is the news
    .executeTakeFirst();
  // joined Listings always carry title and local date, and jsonb lists in ListingFacts shape
  const c = resolveConcert(listings as unknown as ConcertListing[], { unclearMatch: pair ?? false, unlistedVenue: listings[0]!.unlistedVenue });
  await db
    .updateTable('concert')
    .set({
      source_id: c.sourceId,
      licence_class: c.licenceClass,
      title: c.title,
      local_date: c.localDate,
      start_at: c.startAt,
      end_at: c.endAt,
      source_url: c.sourceUrl,
      place_description: c.placeDescription,
      latitude: c.latitude,
      longitude: c.longitude,
      lifecycle_status: c.lifecycleStatus,
      open_stage: c.openStage,
      lineup_tba: c.lineupTba,
      auto_review_status: c.reviewStatus, // review_status is the founder's review_decision, if any, else this
      review_reasons: c.reviewReasons,
    })
    .where('id', '=', concertId)
    .execute();
  // shortcut: an offer is never removed, even once its Source drops it; remove offers no current Listing has when stale links show up.
  for (const o of c.ticketOffers) {
    const values = {
      seller: o.seller ?? null,
      price: o.price ?? null,
      currency: o.currency ?? null,
      availability: o.availability ?? null,
      source_id: o.sourceId,
      licence_class: o.licenceClass,
    };
    // A linked offer is the same offer by its link; a linkless one (a door price) by its availability.
    // shortcut: a linkless offer whose availability changes (available → sold_out) gets a second row; key it by name if that shows up.
    await db
      .insertInto('ticket_offer')
      .values({ ...values, concert_id: concertId, url: o.url ?? null })
      .onConflict((oc) => {
        const target = o.url
          ? oc.columns(['concert_id', 'url']).where('url', 'is not', null)
          : oc.columns(['concert_id', 'availability']).where('url', 'is', null);
        return target.doUpdateSet(values);
      })
      .execute();
  }
}

/** Links a Concert to its Artists (created on first sight) and their candidate External Links; re-linking is a no-op. */
async function linkArtists(db: Db, concertId: string, artists: ListingFacts['artists'], provenance: { source_id: string; licence_class: string }): Promise<void> {
  // shortcut: an Artist is found only by an exact name variant; Artist matching and merging come later (spec #1).
  for (const { name, links } of artists) {
    if (isLineupTba(name)) continue; // a placeholder, not an Artist: the Concert is Lineup TBA
    const artist =
      (await db.selectFrom('artist').select('id').where(sql<boolean>`${name} = ANY(name_variants)`).executeTakeFirst()) ??
      (await db.insertInto('artist').values({ name, name_variants: [name], ...provenance }).returning('id').executeTakeFirstOrThrow());
    await db.insertInto('concert_artist').values({ concert_id: concertId, artist_id: artist.id, ...provenance }).onConflict((oc) => oc.doNothing()).execute();
    for (const url of links) {
      const { service, externalId } = externalLinkService(url);
      await db
        .insertInto('external_link')
        .values({ artist_id: artist.id, service, external_id: externalId, url, ...provenance })
        .onConflict((oc) => oc.doNothing())
        .execute();
    }
  }
}
