# Legal status of platforms, APIs, data sources and services

Stagepoi is non-commercial, and stores external data only if its terms allow every planned use, including AI features ([ADR 0005](../adr/0005-data-allowlist-non-commercial.md)). Each stored fact carries its Source and one licence class: **open** (our own facts, IDs and URLs, CC0, public domain, CC BY with attribution) or **non-commercial** (e.g. MusicBrainz genres and tags). Everything else is never stored, or used live and then discarded. This folder records, per platform, what the terms allow. It is a summary of `docs/research/`, not legal advice.

## How to use this folder

- Before touching a new platform, API or data source, read its file here, or create one from primary sources if none exists.
- Recheck any file whose "Last checked" date is older than 6 months before relying on it.
- Never store data the allowlist excludes.
- When terms change, update the platform's file and the status table below.

## Statuses

| Status | Meaning |
|---|---|
| `allowed: open` | may be stored, licence class open |
| `allowed: non-commercial` | may be stored, licence class non-commercial (drop or license before any monetisation) |
| `live-only` | may be used, but not stored beyond a short cache; keep only Stagepoi's own derived record |
| `link-only` | store only a URL or ID found outside the provider's API; show it as a link, or as the provider's official click-to-load embed where the file allows |
| `usable: processor` | a service that processes our data on our behalf (no data source); the file states which content may be sent |
| `avoid` | don't use |
| `not evaluated` | terms not researched; don't send private data or store anything until they are |

## Status table

| Platform | Status | Used for | Last checked | File |
|---|---|---|---|---|
| Venue websites | allowed: open (facts, URLs; raw Fetches private) | primary Source | 2026-11-26 | [venue-websites.md](venue-websites.md) |
| Venue newsletters | allowed: open (facts, URLs; raw emails private) | Source via Email Worker and R2 | 2026-11-27 | [venue-newsletters.md](venue-newsletters.md) |
| Text and data mining (§44b UrhG) | allowed: raw Fetches private, TDM only, deleted when not needed; honour every opt-out | legal basis for raw Fetches, extraction, evals | 2026-11-29 | [tdm-text-and-data-mining.md](tdm-text-and-data-mining.md) |
| SAX / cybersax.de | avoid until permission (EU database right) | safety-net crawl and Venue discovery, if permitted | 2026-11-26 | [sax-cybersax.md](sax-cybersax.md) |
| Dresden city calendar, opendata.dresden.de | avoid (until permission) | deferred | 2026-11-26 | [dresden-city-calendar.md](dresden-city-calendar.md) |
| Ticketmaster Discovery | live-only | deferred: big shows | 2026-11-26 | [ticketmaster-discovery.md](ticketmaster-discovery.md) |
| JamBase | live-only (storage terms unread) | deferred | 2026-11-26 | [jambase.md](jambase.md) |
| DZT tourism open data | not evaluated | deferred | 2026-11-26 | [german-tourism-open-data.md](german-tourism-open-data.md) |
| OpenStreetMap | allowed: open (ODbL, share-alike) | Venue discovery | 2026-11-26 | [openstreetmap.md](openstreetmap.md) |
| Eventim | link-only | Ticket Offer links | 2026-11-26 | [eventim.md](eventim.md) |
| Reservix, tixforgigs, eventim-light, pretix | link-only | Ticket Offer links | 2026-11-26 | [ticket-shops.md](ticket-shops.md) |
| Eventbrite | not evaluated (links: link-only) | Ticket Offer links | 2026-11-26 | [eventbrite.md](eventbrite.md) |
| Resident Advisor | avoid | – | 2026-11-26 | [resident-advisor.md](resident-advisor.md) |
| DICE | avoid | – | 2026-11-26 | [dice.md](dice.md) |
| PredictHQ | avoid | – | 2026-11-26 | [predicthq.md](predicthq.md) |
| kulturkurier | avoid (licensed) | – | 2026-11-26 | [kulturkurier.md](kulturkurier.md) |
| mvp.de, prinz.de, regioactive, eventfinder, coloRadio, neustadt-ticker | not evaluated (regioactive, eventfinder: avoid) | – | 2026-11-26 | [dresden-listing-sites.md](dresden-listing-sites.md) |
| Songkick / Bandsintown | avoid (APIs); GDPR export via user upload | later: attendance import | 2026-11-28 | [songkick-bandsintown.md](songkick-bandsintown.md) |
| setlist.fm | live-only | later: attended concerts | 2026-11-28 | [setlist-fm.md](setlist-fm.md) |
| MusicBrainz (+ Cover Art Archive) | allowed: open (core) / allowed: non-commercial (tags, genres, ratings) / cover art link-only | Artist identity, links, genres | 2026-11-28 | [musicbrainz.md](musicbrainz.md) |
| ListenBrainz | allowed: non-commercial | later: favourites by username | 2026-11-29 | [listenbrainz.md](listenbrainz.md) |
| Wikidata + Wikimedia Commons | allowed: open (Commons per file, with attribution) | identity, embed IDs, genres, images | 2026-11-28 | [wikidata-wikimedia-commons.md](wikidata-wikimedia-commons.md) |
| Discogs | allowed: open (CC0 dumps) / API not evaluated | genres, styles | 2026-11-28 | [discogs.md](discogs.md) |
| Last.fm | allowed: non-commercial, founder-only from 2026-12-01; images avoid | founder's favourites | 2026-11-29 | [lastfm.md](lastfm.md) |
| Spotify | live-only (≤5 users, login-only too); embed link-only with care; follow trick, playlist links, cookies, extensions avoid | later: favourites, preview | 2026-11-29 | [spotify.md](spotify.md) |
| TIDAL | avoid (links only) | link-out | 2026-11-29 | [tidal.md](tidal.md) |
| Deezer | avoid (links only) | link-out | 2026-11-28 | [deezer.md](deezer.md) |
| Apple Music | link-only; MusicKit sync allowed: open when paid for (99 USD/yr, subscribers only) | link-out, maybe embed, later sync | 2026-11-29 | [apple-music.md](apple-music.md) |
| YouTube / YouTube Music | link-only (embed); Data API avoid; Data Portability API allowed: open after verification | previews, later subscription import | 2026-11-29 | [youtube.md](youtube.md) |
| Bandcamp | link-only (embed with numeric ID) | previews, links | 2026-11-29 | [bandcamp.md](bandcamp.md) |
| SoundCloud | link-only (embed); API avoid | previews | 2026-11-29 | [soundcloud.md](soundcloud.md) |
| Mixcloud | link-only (no widget) | DJ link-out | 2026-11-29 | [mixcloud.md](mixcloud.md) |
| Audiomack | link-only (embed with care) | niche previews | 2026-11-29 | [audiomack.md](audiomack.md) |
| Vimeo | link-only (embed with care) | video previews | 2026-11-29 | [vimeo.md](vimeo.md) |
| Jamendo | avoid | – | 2026-11-29 | [jamendo.md](jamendo.md) |
| Free Music Archive | avoid | – | 2026-11-29 | [free-music-archive.md](free-music-archive.md) |
| Internet Archive | avoid (except CC items) | – | 2026-11-29 | [internet-archive.md](internet-archive.md) |
| fanart.tv | avoid | – | 2026-11-28 | [fanart-tv.md](fanart-tv.md) |
| TheAudioDB | avoid | – | 2026-11-28 | [theaudiodb.md](theaudiodb.md) |
| User data exports, paste/screenshot, GDPR | allowed: open (own records; GDPR applies) | later: favourites and attendance import | 2026-11-29 | [user-data-exports-gdpr.md](user-data-exports-gdpr.md) |
| Third-party exporters (Exportify, TuneMyMusic, Soundiiz, stats.fm) | allowed: open (user-uploaded file); APIs and client-ID reuse avoid | optional Spotify import | 2026-11-29 | [third-party-exporters.md](third-party-exporters.md) |
| Anthropic | avoid for all Source content (30-day retention); as MCP host only publishable Concert facts and the founder's own Taste Profile, training off | candidate model; MCP host (Claude Code, Claude Desktop) | 2026-12-16 | [anthropic.md](anthropic.md) |
| Google Gemini | avoid for all Source content (55-day retention) | candidate model, embeddings | 2026-11-30 | [google-gemini.md](google-gemini.md) |
| OpenRouter | usable: processor for all Source content, newsletters included, and the founder's Taste Profile, only with "ZDR only" and a model that has a ZDR endpoint | candidate models; `pnpm chat` model; embeddings (`baai/bge-m3`) | 2026-11-30 | [openrouter.md](openrouter.md) |
| Langfuse Cloud | usable: processor (EU); Source content only masked in traces; AI features off | tracing, evals | 2026-11-30 | [langfuse-cloud.md](langfuse-cloud.md) |
| Free test mailbox | not evaluated | optional, not planned (Email Worker + R2 instead) | 2026-11-27 | [mail-test-mailbox.md](mail-test-mailbox.md) |
| Cloudflare (Registrar, DNS, Email Routing, Workers, R2) | usable: processor (DPA incorporated; EU R2 bucket; no explicit no-training clause for R2/email) | domain, DNS, newsletter intake | 2026-11-30 | [cloudflare.md](cloudflare.md) |
| Migadu | not evaluated | not planned (fallback if a real mailbox is ever needed) | 2026-11-27 | [migadu.md](migadu.md) |
| Hetzner (Cloud server) | usable: processor (EU location only; DPA accepted in the customer account first) | planned host for the pipeline and Postgres | 2026-12-17 | [hetzner.md](hetzner.md) |
| GitHub (public repo) | allowed: open (only open content) | code, issues | 2026-11-29 | [github.md](github.md) |

Not covered (mentioned in research, not used): Mistral, Groq, Cerebras, OpenAI direct, Ollama (local, no data leaves), Purelymail, mailbox.org, Fastmail, Proton, Zoho, Infomaniak, transactional senders (Brevo, Resend, Postmark, SES), hearthis.at, Mirlo, Faircamp, Nina Protocol, Amazon Music; for hosting ([hosting research](../research/hosting.md)): Healthchecks.io, Tailscale, Netcup, Neon, Supabase, GitHub Actions (beyond the repo), and Cloudflare Tunnel / Access (Zero Trust, to be added to [cloudflare.md](cloudflare.md)). Create a file before using any of them.
