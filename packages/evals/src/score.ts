import { localDate, type ExtractedListing, type ListingFacts } from '@stagepoi/core';

/**
 * One Listing as the founder corrected it: the facts a reader should extract from its Fetch. Committed, so it holds
 * only facts Stagepoi may publish (ADR 0005), never Source text such as descriptions.
 */
export interface LabelledListing {
  key: string; // stable within its Fetch, for pair labels to point at
  title: string;
  artists: string[];
  date: string; // YYYY-MM-DD, the Venue's local date
  start?: string; // HH:MM, the Venue's wall-clock time
  url?: string; // the Listing's own page
  ticketUrls: string[];
  isMusic: boolean;
}

/** A Fetch's labels: every Listing on it, so Listings a reader invents count too. */
export interface FetchLabels {
  fetchId: string;
  source: string; // slug and URL, for whoever corrects the labels
  url: string | null;
  reviewed: boolean; // false while it's the frontier model's draft
  listings: LabelledListing[];
}

/** Two labelled Listings at one Venue on one date, as `<fetch id>#<key>`, and whether they are the same Concert. */
export interface PairLabel {
  a: string;
  b: string;
  same: boolean;
  reviewed: boolean;
}

export const fields = ['title', 'artists', 'date', 'start', 'url', 'ticketUrls'] as const;
export type Field = (typeof fields)[number];

/** How one reader did on one Fetch, as counts so Fetches add up. A labelled Listing it missed is wrong on every field. */
export interface FetchScore {
  listings: number; // labelled
  found: number; // labelled and extracted
  extra: number; // extracted, not labelled
  fields: Record<Field, number>; // correct, out of `listings`
  music: { correct: number; total: number }; // of the found ones
}

// Pages keep their typography (– „“) where labels often use ASCII, so typographic variants count as equal.
const norm = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/[„“”«»]/g, '"')
    .replace(/[‚‘’‹›]/g, "'")
    .toLowerCase();
const sameSet = (a: string[], b: string[]) => JSON.stringify(a.map(norm).sort()) === JSON.stringify(b.map(norm).sort());
const wallTime = (at: Date, timeZone: string) => new Intl.DateTimeFormat('en-GB', { timeZone, timeStyle: 'short' }).format(at);

/** A labelled Listing as a reader would give it, in the label's terms. */
export const asLabel = (l: ListingFacts, timeZone: string) => ({
  title: l.title,
  artists: l.artists.map((a) => a.name),
  date: l.localDate ?? localDate(l.startAt!, timeZone), // ListingFacts carries one of them
  start: l.startAt && wallTime(l.startAt, timeZone),
  url: l.sourceUrl,
  ticketUrls: l.ticketOffers.flatMap((o) => o.url ?? []), // a door price has no link to score
});

/**
 * Pairs a reader's Listings for one Fetch with its labels. Each labelled Listing pairs with an unpaired extracted
 * one of the same date, preferring the same title, else of the same title on another date (a wrong date).
 * Returns the pairs in label order with each field's correctness, the labels left unpaired, and the extra Listings.
 */
export function compareFetch(labels: LabelledListing[], extracted: ListingFacts[], timeZone: string) {
  const unpaired = extracted.map((l) => ({ facts: l, ...asLabel(l, timeZone) }));
  // Exact matches first, so a fallback never takes a Listing that a later label matches exactly.
  const pairs = new Map<LabelledListing, (typeof unpaired)[number]>();
  const pair = (match: (label: LabelledListing, l: (typeof unpaired)[number]) => boolean) => {
    for (const label of labels.filter((label) => !pairs.has(label))) {
      const i = unpaired.findIndex((l) => match(label, l));
      if (i >= 0) pairs.set(label, unpaired.splice(i, 1)[0]!);
    }
  };
  const sameTitle = (label: LabelledListing, l: (typeof unpaired)[number]) => norm(l.title) === norm(label.title);
  pair((label, l) => l.date === label.date && sameTitle(label, l));
  pair((label, l) => l.date === label.date);
  pair(sameTitle);

  const found = labels.flatMap((label) => {
    const l = pairs.get(label);
    if (!l) return [];
    const correct: Record<Field, boolean> = {
      title: norm(l.title) === norm(label.title),
      artists: sameSet(l.artists, label.artists),
      date: l.date === label.date,
      start: l.start === label.start,
      url: l.url === label.url,
      ticketUrls: sameSet(l.ticketUrls, label.ticketUrls),
    };
    return [{ label, extracted: l, correct }];
  });
  return { found, missed: labels.filter((label) => !pairs.has(label)), extra: unpaired };
}

/** Scores a reader's Listings for one Fetch against its labels, paired as `compareFetch` pairs them. */
export function scoreFetch(labels: LabelledListing[], extracted: ListingFacts[], timeZone: string): FetchScore {
  const { found, extra } = compareFetch(labels, extracted, timeZone);
  return {
    listings: labels.length,
    found: found.length,
    extra: extra.length,
    fields: Object.fromEntries(fields.map((f) => [f, found.filter((p) => p.correct[f]).length])) as Record<Field, number>,
    // unclassified counts as wrong
    music: { correct: found.filter((p) => p.extracted.facts.isMusic === p.label.isMusic).length, total: found.length },
  };
}

const showValue = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(', ') : value) || '—';
const listingLine = (l: Pick<LabelledListing, 'date' | 'start' | 'title'>) => [l.date, l.start, l.title].filter(Boolean).join(' ');

/**
 * How a reader's Listings for one Fetch differ from its labels, for `pnpm evals diff`: each wrong field as label →
 * extracted, then missed, extra and failed Listings. Facts only, never Source text such as descriptions (ADR 0005);
 * a reader's error may quote a few characters of the body (a JSON parse error), so it is cut short.
 */
export function diffLines(labels: LabelledListing[], listings: ExtractedListing[], timeZone: string): string[] {
  const { found, missed, extra } = compareFetch(labels, listings.flatMap((l) => (l.status === 'failed' ? [] : [l.facts])), timeZone);
  return [
    ...found.flatMap(({ label, extracted, correct }) => {
      const wrong = fields.filter((f) => !correct[f]);
      return wrong.length ? [listingLine(label), ...wrong.map((f) => `  ${f}: ${showValue(label[f])} → ${showValue(extracted[f])}`)] : [];
    }),
    ...missed.map((l) => `missed: ${listingLine(l)}`),
    ...extra.map((l) => `extra: ${listingLine(l)}`),
    ...listings.flatMap((l) => (l.status === 'failed' ? [`failed: ${l.sourceKey ?? '?'}: ${l.error.replace(/\s*\n\s*/g, ' ').slice(0, 200)}`] : [])),
  ];
}
