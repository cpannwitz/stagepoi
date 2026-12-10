import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { LangfuseClient } from '@langfuse/client';
import { matchConcert, type ListingFacts } from '@stagepoi/core';
import type { Db } from '@stagepoi/db';
import { classifyMusic, judgeSameConcert, withCost, type ConcertToJudge, type Model } from '@stagepoi/pipeline/llm.ts';
import { llmFormats, readerFor, readListings, type Reader } from '@stagepoi/pipeline/pipeline.ts';
import { readLlm } from '@stagepoi/pipeline/readers/llm.ts';
import { parseVenueTime } from '@stagepoi/pipeline/readers/values.ts';
import { asLabel, diffLines, fields, scoreFetch, type FetchLabels, type FetchScore, type LabelledListing, type PairLabel } from './score.ts';

// Committed. The Fetches they label stay in Postgres, pinned: never committed (ADR 0005).
const LABELS = new URL('../labels/', import.meta.url);
const FETCH_LABELS = new URL('fetches/', LABELS);
const PAIRS = new URL('pairs.json', LABELS);

async function fetchRows(db: Db, ids: string[]) {
  if (!ids.length) return []; // `in ()` is invalid SQL
  return db
    .selectFrom('fetch')
    .innerJoin('source', 'source.id', 'fetch.source_id')
    .innerJoin('venue', 'venue.id', 'source.venue_id')
    .innerJoin('city', 'city.id', 'venue.city_id')
    .select(['fetch.id', 'fetch.body', 'fetch.url', 'fetch.fetched_at', 'source.slug', 'source.format', 'source.config', 'source.venue_id', 'city.time_zone'])
    .where('fetch.id', 'in', ids)
    .where('fetch.body', 'is not', null)
    .execute();
}
type FetchRow = Awaited<ReturnType<typeof fetchRows>>[number];
const input = (f: FetchRow) => ({ body: f.body!, url: f.url ?? undefined, fetchedAt: f.fetched_at, timeZone: f.time_zone, config: f.config });

/** Reads a Fetch with its Source's own reader or (`llm`) the LLM extractor; the LLM readers need a model. */
async function readFetch(f: FetchRow, model: Model | undefined, llm: boolean) {
  const reader: Reader | undefined = llm ? model && readLlm(model) : readerFor(f.format, model);
  if (!reader) throw new Error(`no reader for ${f.format}${model ? '' : ' without OPENROUTER_API_KEY'}`);
  return readListings(reader, input(f));
}

async function loadLabels(): Promise<{ fetches: FetchLabels[]; pairs: PairLabel[] }> {
  const files = await readdir(FETCH_LABELS).catch(() => []);
  const fetches = await Promise.all(files.filter((f) => f.endsWith('.json')).map(async (f) => JSON.parse(await readFile(new URL(f, FETCH_LABELS), 'utf8')) as FetchLabels));
  const pairs = JSON.parse(await readFile(PAIRS, 'utf8').catch(() => '[]')) as PairLabel[];
  return { fetches, pairs };
}
const writeJson = (url: URL, value: unknown) => writeFile(url, `${JSON.stringify(value, null, 2)}\n`);

/**
 * Pins each Source's newest successful Fetch into the eval set, so retention keeps it (retiring the Source still
 * deletes it). Only Sources inside the LLM gate: the eval set goes to LLMs.
 */
export async function pin(db: Db, slugs: string[]) {
  const pinned = [];
  for (const slug of slugs) {
    const newest = await db
      .selectFrom('fetch')
      .innerJoin('source', 'source.id', 'fetch.source_id')
      .select(['fetch.id', 'source.format'])
      .where('source.slug', '=', slug)
      .where('fetch.error', 'is', null)
      .where('fetch.body', 'is not', null)
      .orderBy('fetch.fetched_at', 'desc')
      .executeTakeFirst();
    if (!newest) throw new Error(`No successful Fetch of Source ${slug}`);
    if (!llmFormats.includes(newest.format)) throw new Error(`${slug} is a ${newest.format} Source, outside the LLM gate`);
    await db.updateTable('fetch').set({ pinned: true }).where('id', '=', newest.id).execute();
    pinned.push({ source: slug, fetch: newest.id });
  }
  return pinned;
}

const ref = (fetchId: string, key: string) => `${fetchId}#${key}`;
const toJudge = (l: LabelledListing): ConcertToJudge => ({
  listings: [{ title: l.title, artists: l.artists, ...(l.start && { start: `${l.date} ${l.start}` }) }], // as concertToJudge writes it
});

/**
 * Drafts labels with a frontier model, for the founder to correct: every Listing of each pinned Fetch that has no
 * label file yet, then a same-Concert pair for every two labelled Listings of different Fetches at one Venue on one date.
 */
export async function draft(db: Db, model: Model): Promise<void> {
  await mkdir(FETCH_LABELS, { recursive: true });
  const { fetches, pairs } = await loadLabels();
  const labelled = new Set(fetches.map((l) => l.fetchId));
  const pinned = await db.selectFrom('fetch').select('id').where('pinned', '=', true).execute();
  const toDraft = await fetchRows(db, pinned.map((f) => f.id).filter((id) => !labelled.has(id)));

  for (const f of toDraft) {
    const listings = await readListings(readLlm(model), input(f));
    const failed = listings.filter((l) => l.status === 'failed');
    if (failed.length) console.warn(`${f.slug} ${f.id}: ${failed.length} Listings failed: ${failed.map((l) => l.error).join('; ')}`);
    const labels: FetchLabels = {
      fetchId: f.id,
      source: f.slug,
      url: f.url,
      reviewed: false,
      listings: listings.flatMap((l, n) => (l.status === 'failed' ? [] : [{ key: String(n), ...asLabel(l.facts, f.time_zone), isMusic: l.facts.isMusic ?? true }])),
    };
    await writeJson(new URL(`${f.id}.json`, FETCH_LABELS), labels);
    fetches.push(labels);
    console.log(`${f.slug}: ${labels.listings.length} Listings drafted`);
  }

  const venueOf = new Map((await fetchRows(db, fetches.map((l) => l.fetchId))).map((f) => [f.id, f.venue_id]));
  const known = new Set(pairs.map((p) => [p.a, p.b].sort().join()));
  // Fetches gone since labelling (a retired Source) have no Venue and pair with nothing.
  const all = fetches.filter((l) => venueOf.has(l.fetchId)).flatMap((l) => l.listings.map((listing) => ({ fetchId: l.fetchId, source: l.source, listing })));
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      // Dedupe never asks about two Listings of one Source: its source key links them.
      if (a.source === b.source || a.listing.date !== b.listing.date || venueOf.get(a.fetchId) !== venueOf.get(b.fetchId)) continue;
      const [refA, refB] = [ref(a.fetchId, a.listing.key), ref(b.fetchId, b.listing.key)];
      if (known.has([refA, refB].sort().join())) continue;
      let verdict;
      try {
        ({ verdict } = await judgeSameConcert(model, toJudge(a.listing), toJudge(b.listing)));
      } catch (e) {
        console.warn(`${refA} / ${refB} not drafted, label it by hand or draft again: ${e instanceof Error ? e.message : e}`);
        continue;
      }
      if (verdict === 'unsure') console.warn(`${refA} / ${refB}: the model is unsure, drafted as different`);
      pairs.push({ a: refA, b: refB, same: verdict === 'same', reviewed: false });
    }
  }
  await writeJson(PAIRS, pairs);
  console.log(`${pairs.length} same-Concert pairs labelled`);
}

type Item = { kind: 'fetch'; fetchId: string } | { kind: 'pair'; a: string; b: string };
type Output = { kind: 'fetch'; score: FetchScore } | { kind: 'pair'; correct: boolean; judged: boolean };

const ratio = (n: number, d: number) => (d ? n / d : null);

/** The eval set's totals: per-field accuracy over all labelled Listings, is-music over those found, same-Concert over all pairs. */
function summarize(outputs: Output[]) {
  const scores = outputs.flatMap((o) => (o.kind === 'fetch' ? [o.score] : []));
  const pairs = outputs.flatMap((o) => (o.kind === 'pair' ? [o] : []));
  const sum = (pick: (s: FetchScore) => number) => scores.reduce((n, s) => n + pick(s), 0);
  const listings = sum((s) => s.listings);
  return {
    listings,
    extra: sum((s) => s.extra),
    found: ratio(sum((s) => s.found), listings),
    ...Object.fromEntries(fields.map((f) => [f, ratio(sum((s) => s.fields[f]), listings)])),
    is_music: ratio(sum((s) => s.music.correct), sum((s) => s.music.total)),
    pairs: pairs.length,
    pairs_judged: pairs.filter((p) => p.judged).length,
    same_concert: ratio(pairs.filter((p) => p.correct).length, pairs.length),
  };
}

/**
 * Scores a model, with each Source's own reader or (`llm`) the LLM extractor for every Fetch, on the eval set, and
 * records the run as a Langfuse experiment. The model also classifies is-music where the reader doesn't, and judges
 * the pairs the identity rule leaves unclear, as in the pipeline. Fetches gone since labelling (a retired Source) are skipped.
 */
export async function run(db: Db, base: Model, options: { modelId: string; llm: boolean }) {
  const { model, costUsd } = withCost(base);
  const { fetches: labels, pairs } = await loadLabels();
  const unreviewed = labels.filter((l) => !l.reviewed).length + pairs.filter((p) => !p.reviewed).length;
  if (unreviewed) console.warn(`${unreviewed} label files and pairs are still unreviewed drafts`);
  const rows = new Map((await fetchRows(db, labels.map((l) => l.fetchId))).map((f) => [f.id, f]));
  const labelsOf = new Map(labels.filter((l) => rows.has(l.fetchId)).map((l) => [l.fetchId, l]));
  if (labelsOf.size < labels.length) console.warn(`${labels.length - labelsOf.size} labelled Fetches are gone and skipped`);
  const listingOf = (r: string) => {
    const [fetchId, key] = r.split('#');
    const listing = labelsOf.get(fetchId!)?.listings.find((l) => l.key === key);
    return listing && { listing, timeZone: rows.get(fetchId!)!.time_zone };
  };

  const items: Item[] = [
    ...[...labelsOf.keys()].map((fetchId) => ({ kind: 'fetch' as const, fetchId })),
    ...pairs.filter((p) => listingOf(p.a) && listingOf(p.b)).map((p) => ({ kind: 'pair' as const, a: p.a, b: p.b })),
  ];
  if (!items.length) throw new Error('No labels to score: pin Fetches and draft their labels first (README, Evals)');
  const sameOf = new Map(pairs.map((p) => [`${p.a} ${p.b}`, p.same]));

  const task = async (item: Item): Promise<Output> => {
    if (item.kind === 'pair') {
      const [a, b] = [listingOf(item.a)!, listingOf(item.b)!];
      const concert = ({ listing, timeZone }: typeof a) => ({
        title: listing.title,
        startAt: (listing.start && parseVenueTime(`${listing.date}T${listing.start}`, timeZone).at) || null,
        artists: listing.artists,
      });
      // As dedupe decides: the identity rule first, the judge only for what it leaves unclear.
      // shortcut: the judge sees labelled facts, not descriptions; feed it the Fetch's Listings if evals and production diverge.
      const rule = matchConcert(concert(a), [{ id: 'b', ...concert(b) }]);
      const judged = rule !== null && 'unclear' in rule;
      const verdict = judged ? (await judgeSameConcert(model, toJudge(a.listing), toJudge(b.listing))).verdict : rule ? 'same' : 'different';
      // "unsure" leaves both Concerts to review, so it is never right
      return { kind: 'pair', correct: verdict === (sameOf.get(`${item.a} ${item.b}`) ? 'same' : 'different'), judged };
    }
    const f = rows.get(item.fetchId)!;
    const facts: ListingFacts[] = (await readFetch(f, model, options.llm)).flatMap((l) => (l.status === 'failed' ? [] : [l.facts]));
    const toClassify = facts.filter((l) => l.isMusic === undefined);
    if (toClassify.length) {
      // As classifyListings does; a failed call leaves them unclassified, which scores as wrong.
      const verdicts = await classifyMusic(
        model,
        toClassify.map((l) => ({ title: l.title, artists: l.artists.map((a) => a.name), tags: l.sourceTags.map((t) => t.value), ...(l.description && { description: l.description }) })),
      ).catch(() => []);
      toClassify.forEach((l, i) => (l.isMusic = verdicts[i]));
    }
    return { kind: 'fetch', score: scoreFetch(labelsOf.get(item.fetchId)!.listings, facts, f.time_zone) };
  };

  // Item scores are ratios within the item; the run's scores are the eval set's totals.
  const itemScores = (o: Output): Record<string, number | null> =>
    o.kind === 'pair'
      ? { same_concert: Number(o.correct) }
      : {
          found: ratio(o.score.found, o.score.listings),
          ...Object.fromEntries(fields.map((f) => [f, ratio(o.score.fields[f], o.score.listings)])),
          is_music: ratio(o.score.music.correct, o.score.music.total),
        };
  const evaluations = (scores: Record<string, number | null>) =>
    Object.entries(scores).flatMap(([name, value]) => (value === null ? [] : [{ name, value }]));

  const outputs: Output[] = [];
  await new LangfuseClient().experiment.run({
    name: 'Stagepoi eval set',
    runName: `${options.llm ? 'llm extractor' : 'source readers'} · ${options.modelId} · ${new Date().toISOString()}`,
    metadata: { model: options.modelId, reader: options.llm ? 'llm' : 'source' },
    data: items.map((item) => ({ input: item })),
    task: async ({ input }) => {
      const output = await task(input as Item);
      outputs.push(output);
      return output;
    },
    evaluators: [async ({ output }) => evaluations(itemScores(output as Output))],
    runEvaluators: [async () => evaluations({ ...summarize(outputs), cost_usd: costUsd() })],
    maxConcurrency: 4,
  });
  return { ...summarize(outputs), cost_usd: costUsd() };
}

/**
 * Prints how each labelled Fetch's reader output differs from its labels (`diffLines`), for the given Sources or all.
 * Local only, no Langfuse; is-music isn't compared, since most readers leave it to the classifier.
 */
export async function diff(db: Db, model: Model | undefined, options: { llm: boolean; sources: string[] }) {
  const { fetches } = await loadLabels();
  for (const s of options.sources) if (!fetches.some((l) => l.source === s)) console.warn(`${s}: no labelled Fetch`);
  const chosen = fetches.filter((l) => !options.sources.length || options.sources.includes(l.source));
  const rows = new Map((await fetchRows(db, chosen.map((l) => l.fetchId))).map((f) => [f.id, f]));
  for (const labels of chosen) {
    const f = rows.get(labels.fetchId);
    if (!f) {
      console.warn(`${labels.source} ${labels.fetchId}: Fetch gone, skipped`);
      continue;
    }
    if (!model && (options.llm || !readerFor(f.format))) {
      console.warn(`${labels.source} ${labels.fetchId}: its reader is the LLM, skipped without OPENROUTER_API_KEY`);
      continue;
    }
    const lines = diffLines(labels.listings, await readFetch(f, model, options.llm), f.time_zone);
    console.log([`${labels.source} ${labels.fetchId}`, ...(lines.length ? lines : ['all correct']).map((l) => `  ${l}`), ''].join('\n'));
  }
}
