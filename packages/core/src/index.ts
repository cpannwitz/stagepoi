import { z } from 'zod';

const TicketOffer = z
  .object({
    seller: z.string().trim().min(1).optional(),
    url: z.url().optional(), // none for a door price
    price: z.number().nonnegative().optional(), // in major units, e.g. 15.5
    currency: z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 code').optional(),
    availability: z.enum(['available', 'sold_out', 'at_door_only']).optional(),
  })
  .refine((o) => o.url !== undefined || o.price !== undefined, 'a Ticket Offer needs a link or a price')
  .refine((o) => o.price === undefined || o.currency !== undefined, 'a price needs its currency');

/**
 * Every Concert fact a Listing can carry. A Listing is stored with Extraction Status "ok" when it passes as given,
 * "partial" when it passes once its invalid optional facts are dropped, "failed" otherwise.
 */
export const ListingFacts = z
  .object({
    sourceKey: z.string().min(1), // stable per Source, e.g. an iCal UID
    title: z.string().trim().min(1),
    // `links`: Artist pages found next to the Listing, kept raw as candidate External Links
    artists: z.array(z.object({ name: z.string().trim().min(1), links: z.array(z.url()).default([]) })).default([]),
    localDate: z.iso.date().optional(), // when only the day is known; otherwise derived from startAt in the Venue's time zone
    startAt: z.date().optional(),
    endAt: z.date().optional(),
    doorsAt: z.date().optional(),
    ticketOffers: z.array(TicketOffer).default([]),
    sourceUrl: z.url().optional(),
    posterUrl: z.url().optional(), // linked, never downloaded
    description: z.string().optional(), // Source text: private TDM material (ADR 0005)
    // Raw labels as the Source gives them: `field` is where they were found, `kind` what the Source calls them
    sourceTags: z.array(z.object({ value: z.string().trim().min(1), field: z.string(), kind: z.string() })).default([]),
    // The spot of a Concert at the Unlisted Venue, such as a park or street corner
    placeDescription: z.string().trim().min(1).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    // Music or a town event; set by a reader that classifies (the LLM extractor), else by the pipeline's classify step
    isMusic: z.boolean().optional(),
    // The reader found text that looks like a time but couldn't read it (issue #47); counted in the run summary
    unparsedTimeText: z.boolean().optional(),
  })
  .refine((l) => l.startAt || l.localDate, { message: 'needs a start or a local date', path: ['startAt'] });
export type ListingFacts = z.infer<typeof ListingFacts>;

export type ExtractedListing =
  | { status: 'ok'; facts: ListingFacts }
  | { status: 'partial'; facts: ListingFacts; error: string }
  | { status: 'failed'; sourceKey?: string; error: string };

/** Validates one reader candidate, dropping invalid optional facts: the innermost bad list item, else the whole field. */
export function validateListing(raw: Record<string, unknown>): ExtractedListing {
  const asGiven = ListingFacts.safeParse(raw);
  if (asGiven.success) return { status: 'ok', facts: asGiven.data };
  const error = z.prettifyError(asGiven.error);

  const trimmed = structuredClone(raw);
  const holed = new Set<unknown[]>();
  for (const { path } of asGiven.error.issues) {
    const at = path.findLastIndex((p) => typeof p === 'number');
    const list = path.slice(0, at).reduce<any>((o, k) => o?.[k], trimmed);
    if (at > 0 && Array.isArray(list)) {
      delete list[path[at] as number]; // leaves a hole, so the other issues' indexes still hold
      holed.add(list);
    } else delete trimmed[path[0] as string];
  }
  for (const list of holed) list.splice(0, list.length, ...list.filter(() => true)); // filter skips holes

  const withoutInvalid = ListingFacts.safeParse(trimmed);
  if (withoutInvalid.success) return { status: 'partial', facts: withoutInvalid.data, error };
  return { status: 'failed', ...(typeof raw.sourceKey === 'string' && { sourceKey: raw.sourceKey }), error };
}

/** The service an External Link URL points to, with its ID where Stagepoi prefers one (MBID, then Wikidata Q-ID). */
export function externalLinkService(url: string): { service: string; externalId: string | null } {
  const { hostname, pathname } = new URL(url);
  const host = hostname.replace(/^www\./, '');
  const mbid = pathname.match(/^\/artist\/([0-9a-f-]{36})/i)?.[1];
  if (host === 'musicbrainz.org') return { service: 'musicbrainz', externalId: mbid ?? null };
  const qid = pathname.match(/^\/(?:wiki|entity)\/(Q\d+)/)?.[1];
  if (host === 'wikidata.org') return { service: 'wikidata', externalId: qid ?? null };
  return { service: host, externalId: null };
}

/** The calendar date of an instant in a time zone, as YYYY-MM-DD. */
export function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
}

const sameConcertWindowMs = 2 * 60 * 60 * 1000; // "start within about 2 hours" (spec #1)

/**
 * The identity rule. The caller passes only Concerts at the Listing's Venue on its local date; of those, one starting
 * within about 2 hours is the same Concert, and Artist names break ties. Without both starts, only a shared Artist
 * matches; where one side names no Artists, only a title that agrees does. Returns the matching Concert, the Concerts
 * the rule can't decide between (for the LLM judge), or null for a new Concert.
 */
export function matchConcert(
  listing: { title: string; startAt: Date | null; artists: string[] },
  concerts: { id: string; title: string; startAt: Date | null; artists: string[] }[],
): { match: string } | { unclear: string[] } | null {
  const names = (artists: string[]) => new Set(artists.map((n) => n.trim().toLowerCase()));
  const titleKey = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); // Sources differ in dashes and spacing
  const mine = names(listing.artists);
  const myTitle = titleKey(listing.title);
  const near = concerts.flatMap((c) => {
    const gap = listing.startAt && c.startAt ? Math.abs(listing.startAt.getTime() - c.startAt.getTime()) : null;
    if (gap !== null && gap > sameConcertWindowMs) return [];
    const theirs = names(c.artists);
    const shared = [...mine].some((n) => theirs.has(n));
    // An artist-less bar night and a concert can share an evening (issue #80): without Artists, the titles must agree,
    // or one extend the other ("The Testers – Tour 2026").
    // shortcut: a prefix still matches a generic title ("Jazz" / "Jazz Session mit X"); compare whole words if the judge sees false merges.
    const theirTitle = titleKey(c.title);
    const sameTitle = myTitle !== '' && theirTitle !== '' && (myTitle.startsWith(theirTitle) || theirTitle.startsWith(myTitle));
    return [{ id: c.id, shared, match: shared || (gap !== null && (mine.size === 0 || theirs.size === 0) && sameTitle) }];
  });
  const byArtist = near.filter((c) => c.shared);
  const best = byArtist.length ? byArtist : near.some((c) => c.match) ? near.filter((c) => c.match) : near;
  if (best.length === 1 && best[0]!.match) return { match: best[0]!.id };
  return best.length ? { unclear: best.map((c) => c.id) } : null;
}

/** Source Ranks, most authoritative first. */
export const sourceRanks = ['venue', 'ticket_shop', 'city_listing', 'aggregator'];

// Explicit wording in a Listing's title, German or English; the description is too full of "if cancelled…" fine print.
// shortcut: titles only, and no structured status (iCal STATUS, schema.org eventStatus); add those when a Source uses them.
const explicitStatuses = [
  ['cancelled', /\b(abgesagt|entfällt|fällt aus|cancell?ed)\b/i],
  ['postponed', /\b(verschoben|neuer termin|postponed|rescheduled)\b/i],
  ['moved', /\b(verlegt|ortswechsel|moved)\b/i], // shortcut: "verlegt auf <date>" is really postponed; tell them apart if it shows up
] as const;

// No fixed Artists by design. Review catches what this wording misses or wrongly matches.
const openStage = /\b(open[- ]?(mic|stage)|offene bühne|jam[- ]?session|jazz[- ]?jam|street[- ]?session)\b/i;

/** Artists not announced yet, in a title or as a placeholder Artist name such as "TBA". */
export const isLineupTba = (text: string) => /\b(tba|tbc|to be announced|line-?up folgt)\b/i.test(text);

/** One Source's latest Listing of a Concert, with what Source Rank and Review Status need. */
export interface ConcertListing {
  sourceId: string;
  sourceRank: string;
  licenceClass: string;
  fetchedAt: Date;
  extractionStatus: string;
  title: string;
  localDate: string;
  startAt: Date | null;
  endAt: Date | null;
  doorsAt: Date | null;
  sourceUrl: string | null;
  placeDescription: string | null;
  latitude: number | null;
  longitude: number | null;
  ticketOffers: ListingFacts['ticketOffers'];
  artists: ListingFacts['artists'];
  dropped: boolean; // missing from a newer Fetch of its Source, made while the Concert wasn't over yet
}

/**
 * A Concert's facts from its Listings, one per Source: all from the highest-ranked Listing, so they carry one Source
 * and licence class (ADR 0005); every Ticket Offer (the highest-ranked version of each URL, or of each linkless availability); and a Review Status with its reasons.
 */
export function resolveConcert(
  listings: ConcertListing[],
  // unclearMatch: a look-alike the identity rule couldn't tell apart, with the LLM judge's reason once it was unsure
  { unclearMatch, unlistedVenue }: { unclearMatch: false | { judgeReason: string | null }; unlistedVenue: boolean },
) {
  const ranked = listings.toSorted(
    (a, b) => sourceRanks.indexOf(a.sourceRank) - sourceRanks.indexOf(b.sourceRank) || b.fetchedAt.getTime() - a.fetchedAt.getTime(),
  );
  const top = ranked[0]!;

  const reasons: string[] = [];
  if (new Set(listings.map((l) => l.localDate)).size > 1) reasons.push('Sources disagree on the date');
  // shortcut: a Listing's Venue is its Source's Venue, so Sources can't disagree on it yet; compare Venues once a Source lists several.
  // The highest-ranked explicit wording wins. Never cancelled automatically: a vanished Listing may just be a broken page.
  const explicitStatus = ranked.map((l) => explicitStatuses.find(([, wording]) => wording.test(l.title))?.[0]).find(Boolean);
  // Only the highest-ranked Source counts: a ticket shop drops sold-out shows the Venue still lists.
  const dropped = !explicitStatus && top.dropped;
  if (dropped) reasons.push('missing from the latest Fetch of a Source that listed it');
  const isOpenStage = ranked.some((l) => openStage.test(l.title));
  if (isOpenStage) reasons.push('Open Stage');
  if (unlistedVenue) reasons.push('at the Unlisted Venue');
  if (unclearMatch) {
    const { judgeReason } = unclearMatch;
    reasons.push(`maybe the same Concert as another one, ${judgeReason === null ? 'waiting for the LLM judge' : `the LLM judge is unsure: ${judgeReason}`}`);
  }
  if (listings.length === 1) {
    const shaky = [
      top.extractionStatus === 'partial' && 'partially extracted',
      !top.startAt && !top.doorsAt && 'no start time', // doors are enough (issue #47)
      top.sourceRank !== 'venue' && "not the Venue's own Source",
    ].filter((s) => s !== false);
    if (shaky.length) reasons.push(`single shaky Listing: ${shaky.join(', ')}`);
  }

  const offers = new Map<string, ListingFacts['ticketOffers'][number] & { sourceId: string; licenceClass: string }>();
  for (const l of ranked)
    for (const o of l.ticketOffers) {
      const key = o.url ?? `linkless ${o.availability}`; // the identity ticket_offer keeps: a link, or the availability of a linkless offer
      if (!offers.has(key)) offers.set(key, { ...o, sourceId: l.sourceId, licenceClass: l.licenceClass });
    }

  return {
    sourceId: top.sourceId,
    licenceClass: top.licenceClass,
    title: top.title,
    localDate: top.localDate,
    startAt: top.startAt,
    endAt: top.endAt,
    sourceUrl: top.sourceUrl,
    placeDescription: top.placeDescription,
    latitude: top.latitude,
    longitude: top.longitude,
    lifecycleStatus: explicitStatus ?? (dropped ? 'unconfirmed' : 'scheduled'),
    openStage: isOpenStage,
    lineupTba: isLineupTba(top.title) || top.artists.some((a) => isLineupTba(a.name)),
    reviewStatus: reasons.length ? 'needs_review' : 'accepted',
    reviewReasons: reasons,
    ticketOffers: [...offers.values()],
  };
}
