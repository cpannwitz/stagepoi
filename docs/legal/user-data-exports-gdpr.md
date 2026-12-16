# User-uploaded data exports, paste/screenshot import, and GDPR

- **Status:** `allowed: open` (Stagepoi's own records from data the user brings; personal data under GDPR)
- **Last checked:** 2026-11-29 · **Recheck by:** 2027-05-29 (+6 months)

## What we use it for
Later: favourite-Artist and attendance import from Spotify Account data, Google Takeout (YouTube/YT Music), Apple, Deezer, TIDAL (Art. 15/20 email), Songkick/Bandsintown GDPR exports, CSV (`name[,url|mbid]`), pasted links/names, screenshots read by an LLM.

## Allowed
- Provider **developer** terms don't apply: "no API, client ID or platform is used". Spotify's Developer Policy even exempts "enabling a user to transfer their personal data" **[interpretation]**.
- Lawful basis: contract (Art. 6(1)(b)) for "show concerts of my favourites"; consent (Art. 6(1)(a)) for AI recommendations or keeping full history.
- Pasted links resolve through MusicBrainz URL lookup (no provider API).

## Forbidden / restricted
- Art. 20 binds the *sending* controller; Stagepoi as receiver "is responsible for ensuring that the portable data provided are relevant and not excessive"; data "not necessary ... should be deleted as soon as possible"; third parties' data may not be used "for his own purposes" ([WP242 rev.01](https://ec.europa.eu/newsroom/article29/items/611233)). State the purpose before the upload.
- Minimisation (Art. 5(1)(c)): parse in the browser; send only `{name, provider_uri}`. Discard IPs, user agents, per-stream timestamps, search queries (Extended history holds "IP address, user agent, country").
- Special categories (Art. 9): listening data can indirectly reveal religion, politics, sexual orientation (CJEU C‑184/20, C‑252/21). Explicit consent before profiling; never share taste profiles.
- Screenshots: OCR on the device first and send only text names (Spotify User Guidelines ban "ingesting Spotify Content into a machine learning or AI model", see [spotify.md](spotify.md)); delete the image right after extraction; LLM processor needs a DPA, EU/SCC terms, no training on inputs.
- Exporter CSVs (Exportify, TuneMyMusic): see [third-party-exporters.md](third-party-exporters.md).
- Never fetch a user's public Bandcamp fan page, Spotify profile or Last.fm profile HTML. Never automate GDPR requests as the user.
- Never commit real exports or fixtures with users' data; synthesise test files.

## The founder's Taste Profile (spec #85, checked 2026-12-16)
- Liked Artists, genres and past Concerts, typed into a question or kept in a gitignored local file. It is the founder's own personal data, used by the founder for their own recommendations: the household exemption (GDPR Art. 2(2)(c)) applies, and no consent or privacy policy is needed while only the founder uses it **[interpretation]**.
- It may reach Anthropic through an MCP host (Anthropic is then controller of what it receives; 30-day retention with the training setting off) and the chat model through OpenRouter ZDR (processor, nothing kept). Rules: [anthropic.md § MCP rules](anthropic.md#mcp-rules) and [openrouter.md](openrouter.md).
- Langfuse traces of `pnpm chat` carry it unmasked, and Hobby keeps traces until deleted by trace ID ([langfuse-cloud.md](langfuse-cloud.md)). Acceptable for the founder's own data; delete those traces if the founder wants them gone.
- **Never** another person's data: past Concerts as free text name no companions, and once Users exist, their Taste Profiles need consent (Art. 6(1)(a), and Art. 9(2)(a) where taste hints at special categories) and a processor with a DPA. Anthropic as a consumer MCP host is no processor, so Users' Taste Profiles never go there.

## What we may store
- Favourite(user, artist_mbid, name, source, source_rank, imported_at); Attendance (Artist MBID, Venue, date). Personal data: provide export (Art. 20), deletion (Art. 17), privacy policy before collection.

## Attribution / display
- None.

## Open doubts / unverified
- Export file contents for Apple, Deezer, TIDAL, Songkick, Bandsintown unverified; Spotify delivery time not stated (GDPR Art. 12(3): within one month; about 5 days per a third-party blog). Deep link: `https://www.spotify.com/account/privacy/`.
- Screenshot route vs Spotify's ML ban: "residual risk is low but not zero".

## Evidence
- [music-apis/user-data-exports-and-gdpr.md](../research/music-apis/user-data-exports-and-gdpr.md), [music-apis/import-routes.md](../research/music-apis/import-routes.md), [music-apis/songkick-bandsintown-export.md](../research/music-apis/songkick-bandsintown-export.md)
