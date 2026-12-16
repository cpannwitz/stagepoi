# Stagepoi: Vision

> Living document, updated as the initial grilling settles answers. "Open" items are not decided yet.

## Vision

Nobody misses a great small gig in their own town again.

## Mission

Help music fans discover local concerts by their favourite bands, discover new bands at their favourite local venues, and keep a history of the concerts they attended.

## Problem

Big venues and famous bands are already easy to find. Small venues and small bands are not: their concerts are spread across venue websites and social posts, and nobody aggregates them reliably. Existing apps (Songkick, Bandsintown) focus on the well-known end, and their favourite-artist sync from streaming services has proven unreliable.

## Audience

1. The founder, for personal use first.
2. Friends.
3. Later: the public, across more regions.

## Principles

- **Nothing small gets left behind**: Concerts of every size are in scope, from street sessions to festivals. Big events are easy to collect, so the pipeline is judged on whether it also catches the small show at a favourite pub.
- **Music events, not town events**: everything music-related, nothing else (no bus tours, markets or generic "what's on" listings).
- **Venue-first, Artist-second**: ingestion starts from Venues so small local shows are found; Artist-based sources supplement it.
- **Every normally available source**: APIs, RSS, iCal, newsletter emails, and small-scale scraping of small sites where it's easy. No scraping of big global platforms or social networks.
- **Best tool, not AI for its own sake**: where a traditional, best-in-class non-AI tool exists, use it. AI is used where it's actually the better tool.
- **Inspired by Songkick/Bandsintown, not a copy of them.**
- **Data before product**: data pipeline → data qualification → backend + MCP → only then an app or frontend.
- **Lean and cost-free**: TypeScript, web technologies, Postgres. Scale only when it's needed; pay only when it's needed. Very small sums for small hosted models are fine; local models (Ollama) are for testing, not daily runs.
- **Legally clean data**: store only allowlisted data, each fact with its Source and licence class (open or non-commercial); everything else is never stored or only used live (ADR 0005). The legal status of every platform is tracked in `docs/legal/`.
- **Learning vehicle**: the project exists as much to practise modern AI engineering (own models, RAG, observability, evals) as to ship a product. "Own models" means running, comparing and evaluating open-weight models on the eval set for now. Fine-tuning comes later, and only on our own labels and facts or on synthetic pages generated from them, never on stored Source content (ADR 0005).

## Current phase: data pipeline

**Destination**: for Dresden, a registry of ~20–30 hand-picked Venues; their upcoming Concerts are refreshed daily into Postgres; every Concert carries a Review Status (accepted / needs-review / rejected); and an eval set measures extraction accuracy.

**First region**: Dresden, Germany, the founder's home town, whose venues the founder knows well enough to judge results. The model is global-ready from day one.

**First task**: the founder picks the 20–30 Venues from the candidates in `docs/research/dresden-concert-sources.md`, with at least one of each Source format.

**Sources this phase** (from `docs/research/dresden-concert-sources.md`):
1. Venues with machine-readable calendars (iCal, RSS, JSON-LD, JSON API), via one shared reader per format.
2. Thin per-Venue HTML scrapers for the remaining hand-picked Venues.
3. A safety-net Source to catch Concerts at Venues not yet in the registry and to cross-check: SAX (cybersax.de) is the candidate, but it is **avoid until permission** because of the EU database right; look for a better Source first, otherwise ask SAX by email. Until then, coverage is spot-checked manually.
4. Venue newsletters via a dedicated mailbox, once the above work.

**LLM gate**: Source content (Venue pages, newsletters, eval inputs) goes only to LLM endpoints that neither train on nor retain it (ADR 0005). Today that means OpenRouter with "ZDR only" set account-wide, or Ollama locally. Anthropic and Gemini keep inputs for abuse checks, so they're out unless zero retention is agreed. Langfuse traces of Source content are masked. The MCP server sends only allowlisted Concert facts and the founder's own Taste Profile, so Claude Code or Claude Desktop may host it (training off); other users' data waits for its own check. Details: `docs/legal/`.

Deferred: Ticketmaster, JamBase, the city calendar (needs permission), the tourism open-data API.

**How data flows**: each Source yields Listings; Listings are deduplicated into Concerts, so nothing is stored twice. Parsing is deterministic first (feeds, JSON-LD, selectors); an LLM handles unstructured HTML and emails, classification and matching help. Listings carry an Extraction Status; Concerts carry a Review Status. Agreement between Sources can auto-accept; a single shaky Listing goes to review.

**Venue registry**: the founder hand-picks the Venues. Venue Candidates found by Sources or discovery (SAX directory, OpenStreetMap) go through the same review; a candidate backed by several Sources can be added automatically.

**Review**: the founder reviews in a database UI for now. A dedicated review UI, or an MCP tool, comes later.

**Special cases flagged for review**: Open Stages and Concerts at the Unlisted Venue. A Lineup TBA is a normal Concert that's re-checked on later Fetches.

**Concert facts this phase**: title, Artists, Venue, start (plus end and doors if known), Ticket Offers (seller, link, price and currency if known, availability), source link, poster URL (linked, never downloaded), original description text, Lifecycle Status, Review Status.

**Artists this phase**: real entities from the start, with name variants and External Links. The MBID is the preferred identity (Wikidata second) but never required: many small bands have none. Capture every ID on every platform we can find, for maximum flexibility. Links to Artist pages found next to a Concert on Venue pages are stored raw as candidate External Links. No matching yet: each new name becomes a new Artist; duplicates are merged later.

**Source Tags**: genre labels and tour or series names that Sources give are stored raw on the Listing, each with its provenance (Source, the field or spot it came from, the Source's own label kind if any, language), so they can be identified and classified later. No normalising into genres or Tours yet.

**Beyond Dresden**: the model allows Concerts and Venues in any City (e.g. from Artist-based Sources or history imports later); only Dresden is fetched now.

**Users**: users, favourites and attendance are not in this phase's schema; this phase guarantees stable, never-deleted Concert and Artist IDs for them to point at.

**Scope in time**: upcoming Concerts only. Past Concerts come later, possibly together with importing users' history from Songkick, Bandsintown or other apps (feasibility unknown).

**Language**: Source text is stored as written (mostly German), not translated. Code, schema and docs are in English.

**Politeness**: at most one request every few seconds per site, at most one fetch per Source per day (a Source that follows its programme page's links to per-Concert pages fetches up to 100 of them in that one daily fetch), robots.txt respected, skip unchanged content, and an honest User-Agent with a project contact address. The contact is https://stagepoi.com once it serves a page; until then, the GitHub repo URL.

**Mail**: the domain stagepoi.com is registered at Cloudflare, so its DNS is there too. Newsletters are subscribed as `newsletters+<venue>@stagepoi.com`; the Venue registry records the address used for each one. Cloudflare Email Routing passes every email to an Email Worker, which stores it unparsed in R2. The pipeline reads those files, and each email becomes one Fetch. There is no mailbox and no IMAP. Receiving stays within the free tiers (`docs/research/mail-providers.md`).

**Identity rules**: one Concert per performance occurrence. Three nights in a row are three Concerts; a weekly night is a new Concert each week; an all-nighter is one Concert with a start and an end; a multi-day festival is one Concert until Festivals are modelled. Two Listings are the same Concert when they share the Venue and the local date and start within about 2 hours, with Artist names deciding the unclear cases, and titles deciding them when one side names no Artists (an LLM judges only what's still unclear).

**Conflicts**: the Source Rank decides minor differences; disagreement on a key fact (date, Venue) sends the Concert to review.

**History**: Concerts are never deleted. A Concert that disappears from its Source becomes "unconfirmed" and goes to review rather than being marked cancelled. Every Fetch is stored as it arrived.

**Evals**: about 100 Listings from about 10 Venues of mixed formats, labelled for correct fields, is-music and same-Concert pairs. A hosted frontier model drafts the labels and the founder corrects them. Revisit the eval set, especially for coverage, when expanding to other cities.

## Stack

- **Runtime and repo**: Node 26 LTS, TypeScript, pnpm workspaces monorepo from the start (ADR 0003).
- **Packages**: `packages/core` (shared domain types, helpers and domain functions, from the start), `packages/db` (Kysely schema, migrations, generated types), `packages/pipeline` (`fetch`, `extract`, `dedupe` and Source readers), `packages/evals` (runner and labels; its Fetches stay pinned in the database). Backend, MCP and app packages are added in their phases.
- **Global-ready**: Cities with country and IANA time zone, coordinates, international addresses, instants plus time zone, currencies, Source languages (ADR 0004). Only Dresden is ingested now.
- **Database**: Postgres (Docker locally), Kysely with hand-written migrations (ADR 0001).
- **Pipeline**: CLI commands (`fetch`, `extract`, `dedupe`) run by cron; pg-boss only if cron stops being enough.
- **Parsing**: cheerio, node-ical, feedsmith, imapflow, robots-parser, p-limit; Zod 4 for schemas.
- **AI**: Vercel AI SDK 7; Langfuse Cloud (EU, free tier) for tracing and experiments; Vitest golden fixtures for parsers. Candidate models compete on the eval set through OpenRouter zero-data-retention endpoints (tested: gpt-oss-20b, gpt-oss-120b, Claude Haiku 5.5; Gemini has none); model IDs are pinned; see the LLM gate. Ollama for local experiments only.
- **Later**: pgvector + embeddings (Artist matching, semantic search), MCP SDK v2, Langfuse prompt management, a reranker if evals show the need, an agent framework only for an actual agent feature.

Research behind these choices: `docs/research/`. Expected costs: `docs/COSTS.md`.

## Next phases

- **Backend + MCP**, including a review tool.
- **Favourite-Artist import**: a key feature of the later app and an important investment. It needs its own deep research (Spotify, TIDAL, Deezer, Last.fm, MusicBrainz; what social sign-in unlocks) and its own grilling.
- **App / frontend**: a web app is required; native Android/iOS apps are nice to have; an MCP server plus plugins/skills make Stagepoi usable from agents.

Feature ideas and user stories: `docs/FEATURES.md`.

## Non-goals (for now)

- Monetization. Stagepoi is **non-commercial** (ADR 0005): a learning hobby project that benefits some users along the way. If it ever takes off, partnerships and licences can be negotiated then.
- An app or frontend before the data pipeline is stable.
- Favourite-Artist import in the data pipeline phase.

## Open questions

- Where the pipeline runs day to day (Raspberry Pi, a small VM, CI); needs its own research later
- Festival modelling
