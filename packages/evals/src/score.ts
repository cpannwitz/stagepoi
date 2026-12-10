import { localDate, type ListingFacts } from '@stagepoi/core';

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
 * Scores a reader's Listings for one Fetch against its labels. Each labelled Listing pairs with an unpaired extracted
 * one of the same date, preferring the same title, else of the same title on another date (a wrong date).
 */
export function scoreFetch(labels: LabelledListing[], extracted: ListingFacts[], timeZone: string): FetchScore {
  const unpaired = extracted.map((l) => ({ facts: l, ...asLabel(l, timeZone) }));
  const score: FetchScore = {
    listings: labels.length,
    found: 0,
    extra: 0,
    fields: Object.fromEntries(fields.map((f) => [f, 0])) as Record<Field, number>,
    music: { correct: 0, total: 0 },
  };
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

  for (const [label, l] of pairs) {
    score.found++;
    const correct: Record<Field, boolean> = {
      title: norm(l.title) === norm(label.title),
      artists: sameSet(l.artists, label.artists),
      date: l.date === label.date,
      start: l.start === label.start,
      url: l.url === label.url,
      ticketUrls: sameSet(l.ticketUrls, label.ticketUrls),
    };
    for (const f of fields) score.fields[f] += Number(correct[f]);
    score.music.total++;
    score.music.correct += Number(l.facts.isMusic === label.isMusic); // unclassified counts as wrong
  }
  score.extra = unpaired.length;
  return score;
}
