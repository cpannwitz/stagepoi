import { describe, expect, it } from 'vitest';
import type { ListingFacts } from '@stagepoi/core';
import { readListings } from '@stagepoi/pipeline/pipeline.ts';
import { diffLines, scoreFetch, type LabelledListing } from './score.ts';

const tz = 'Europe/Berlin';
const label = (l: Partial<LabelledListing> = {}): LabelledListing => ({
  key: '0',
  title: 'Kraftklub',
  artists: ['Kraftklub', 'Blond'],
  date: '2026-12-04',
  start: '20:00',
  url: 'https://venue.example/kraftklub',
  ticketUrls: ['https://tickets.example/1'],
  isMusic: true,
  ...l,
});
const extracted = (l: Partial<ListingFacts> = {}): ListingFacts => ({
  sourceKey: 'k',
  title: 'Kraftklub',
  artists: [
    { name: 'Blond', links: [] },
    { name: 'Kraftklub', links: [] },
  ],
  startAt: new Date('2026-12-04T19:00:00Z'), // 20:00 in Dresden
  sourceUrl: 'https://venue.example/kraftklub',
  ticketOffers: [{ url: 'https://tickets.example/1' }],
  sourceTags: [],
  isMusic: true,
  ...l,
});

describe('scoreFetch', () => {
  it('scores a Listing extracted as labelled correct on every field', () => {
    expect(scoreFetch([label()], [extracted()], tz)).toEqual({
      listings: 1,
      found: 1,
      extra: 0,
      fields: { title: 1, artists: 1, date: 1, start: 1, url: 1, ticketUrls: 1 },
      music: { correct: 1, total: 1 },
    });
  });

  it('ignores dash and quote variants in titles and Artists', () => {
    const score = scoreFetch(
      [label({ title: 'GO-ABEND "Nikolaus"', artists: ['A-ha'] })],
      [extracted({ title: 'GO‑ABEND „Nikolaus“', artists: [{ name: 'A–ha', links: [] }] })],
      tz,
    );
    expect(score.fields).toMatchObject({ title: 1, artists: 1 });
  });

  it('pairs a Listing by date or title, and counts missed Listings wrong on every field and invented ones as extra', () => {
    const labels = [
      label({ key: '0', title: 'Jazz Jam', artists: [], date: '2026-12-03', start: undefined, url: undefined, ticketUrls: [] }),
      label({ key: '1', title: 'Jazz Jam', artists: [], date: '2026-12-10', start: undefined, url: undefined, ticketUrls: [] }),
      label({ key: '2' }), // Kraftklub on the 4th, missed
    ];
    const read = [
      extracted({ title: 'jazz  jam', artists: [], localDate: '2026-12-03', startAt: undefined, sourceUrl: undefined, ticketOffers: [] }),
      extracted({ title: 'Jazz Jam', artists: [], localDate: '2026-12-11', startAt: undefined, sourceUrl: undefined, ticketOffers: [], isMusic: false }),
      extracted({ title: 'Flohmarkt', localDate: '2026-12-05', startAt: undefined }),
    ];
    expect(scoreFetch(labels, read, tz)).toEqual({
      listings: 3,
      found: 2,
      extra: 1,
      fields: { title: 2, artists: 2, date: 1, start: 2, url: 2, ticketUrls: 2 },
      music: { correct: 1, total: 2 },
    });
  });

  it('leaves an exact match to its own label rather than an earlier label of the same date', () => {
    const labels = [label({ key: '0', title: 'Support Night' }), label({ key: '1' })];
    expect(scoreFetch(labels, [extracted()], tz)).toMatchObject({ found: 1, fields: { title: 1 } });
  });
});

describe('diffLines', () => {
  it('lists wrong fields, missed, extra and failed Listings, as facts only', async () => {
    const labels = [label({ key: '0' }), label({ key: '1', title: 'Jazz Jam', artists: [], date: '2026-12-10', start: undefined, url: undefined, ticketUrls: [] })];
    const fakeReader = () => [
      extracted({ startAt: new Date('2026-12-04T20:00:00Z'), artists: [{ name: 'Kraftklub', links: [] }], description: 'Source text, never shown' }),
      extracted({ title: 'Flohmarkt', localDate: '2026-12-05', startAt: undefined }),
      { sourceKey: 'broken' },
    ];
    const lines = diffLines(labels, await readListings(fakeReader, { body: '', fetchedAt: new Date(), timeZone: tz }), tz);

    expect(lines.slice(0, 5)).toEqual([
      '2026-12-04 20:00 Kraftklub',
      '  artists: Kraftklub, Blond → Kraftklub',
      '  start: 20:00 → 21:00',
      'missed: 2026-12-10 Jazz Jam',
      'extra: 2026-12-05 Flohmarkt',
    ]);
    expect(lines[5]).toMatch(/^failed: broken: .*title/);
    expect(lines).toHaveLength(6);
    expect(lines.join('\n')).not.toContain('Source text');
  });
});
