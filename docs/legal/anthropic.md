# Anthropic (Claude API)

- **Status:** `avoid` for Source content, newsletters and public Venue pages alike (inputs are kept for up to 30 days, and zero data retention needs a sales agreement). **As MCP host** (Claude Code, Claude Desktop), publishable Concert facts and the founder's own Taste Profile may be sent, under the [MCP rules](#mcp-rules) below.
- **Last checked:** 2026-12-16 (MCP host section; the API sections were last read 2026-11-30) · **Recheck by:** 2027-05-30 (+6 months from the older reading)

## What we use it for
Candidate model `claude-haiku-5-5` ($0.10/$0.50 per M tokens up to 100k prompt tokens) for extraction, is-music classification and the same-Concert judge. A frontier model drafts eval labels.

Claude Code and Claude Desktop as **MCP host** for the Stagepoi MCP server (spec #85): the founder asks questions, and the host calls the server's tools.

## Contract
- **Commercial Terms** (effective 2025-06-17, [terms](https://www.anthropic.com/legal/commercial-terms)) govern API use. For a Customer in the EEA, the contracting party is **Anthropic Ireland, Limited**, with Irish law and Dublin arbitration (sections J.2.a, M.7).
- **Individuals**: the Customer is "you or the organization ... that you represent", so a private person is not excluded. But: "Services under these Terms are not for consumer use". "Consumer use" is not defined. Building a pipeline is developer use, not consumer use **[interpretation]**.
- **DPA** (effective 2025-02-24, [DPA](https://www.anthropic.com/legal/data-processing-addendum)): "incorporated into these Terms by reference", so no separate signature. It includes the 2021 SCCs (Module 2 and 3), plus UK and Swiss addenda.
- **Sub-processors** ([trust.anthropic.com/subprocessors](https://trust.anthropic.com/subprocessors)): Google Cloud, AWS and Microsoft Azure (worldwide) for infrastructure, Cloudflare for routing, Stripe for billing, and several US support and fraud tools.

## Allowed
- Nothing from Sources, until zero data retention is in place. For the record, there is **no training**: "Anthropic may not train models on Customer Content from Services" (Commercial Terms §B). The only exceptions are explicit feedback (thumbs up/down) and the opt-in Development Partner Program ([privacy center, 2026-03-16](https://privacy.claude.com/en/articles/7996885-how-do-you-use-personal-data-in-model-training)).

## Forbidden / restricted
- **All Source content, public Venue pages included: not allowed.** ADR 0005 requires providers that neither train on nor retain Source content. Anthropic deletes API inputs and outputs "within 30 days of receipt or generation" ([privacy center, 2026-07-01](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)). Content flagged under the Usage Policy is kept "for up to 2 years".
- **Zero data retention** exists only as an arrangement with sales, per organization. It does not cover "Any usage in the Claude Console, including playground" ([API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). It is not known whether a private individual can get it. If we ever get it, newsletters through the API (not the Console) could be allowed, and this file must be updated first.
- Never use the feedback buttons or join the Development Partner Program with Source content: that allows training and 5-year retention.
- Never send Spotify, TIDAL, Deezer or SoundCloud content to any model (see those files).

## As MCP host (Claude Code, Claude Desktop)

### What reaches Anthropic
- **Every tool result.** The MCP server runs on the founder's machine, but the host passes what a tool returns to the model. Client tools "run in your application", and "Your code runs the operation and sends back a `tool_result`" in the next request to Claude ([tool use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview), read 2026-12-16). Claude Code sends "all user prompts and model outputs" over the network ([Claude Code data usage](https://code.claude.com/docs/en/data-usage), read 2026-12-16). So whatever a Stagepoi tool returns, and whatever the founder types, sits on Anthropic's servers like any other input **[interpretation: neither page names MCP tool results explicitly]**.
- **Retention.** Consumer accounts (Free, Pro, Max): "Users who don't allow data use for model improvement: 30-day retention period"; with the setting on, "5-year retention period", and "We will train new models using data from Free, Pro, Max, and Ultra accounts when this setting is on (including when you use Claude Code from these accounts)" (data usage page). The setting is at claude.ai/settings/data-privacy-controls. Commercial accounts (Team, Enterprise, API key): "30-day retention period", and "Anthropic does not train generative models using code or prompts sent to Claude Code under commercial terms" (same page).
- **Training even with the setting off**: the [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) (effective 2025-10-08, §4) train on Materials anyway when "(1) you provide Feedback to us regarding any Materials, or (2) your Materials are flagged for safety review". `/feedback`, `/bug` and `/share` send "a copy of your conversation history" and those transcripts "are retained for 5 years"; a session-quality survey records "only your rating", unless you agree to upload the transcript, which is then kept "for up to 6 months" (data usage page).
- **Zero data retention** for Claude Code "is available to qualified accounts on Claude for Enterprise" only ([ZDR](https://code.claude.com/docs/en/zero-data-retention)), not to a private person. So the host can never carry Source content.
- **Personal data**: for consumer accounts Anthropic is controller; for the EEA that is "Anthropic Ireland, Limited", data goes "to our servers in the US, or to other countries outside the European Economic Area" under adequacy decisions and SCCs, and the legal basis for providing the service with Inputs and Outputs is "Contract" ([privacy policy](https://www.anthropic.com/legal/privacy), effective 2026-12-10, §§5, 9, 10). The sender is "responsible for ensuring you have the necessary rights, permissions, or authority" (§1). Anthropic is no processor here, so it can't receive anyone else's personal data on Stagepoi's behalf **[interpretation]**.

### Why publishable Concert facts are fine
- ADR 0005's LLM gate covers **Source content**: raw Fetches and Source description text. Concert facts (title, Artists, Venue, date and times, Lifecycle Status, Ticket Offers, links) are Stagepoi's own extracted facts, licence class **open**, made to be shown publicly with a link to their Source ([venue-websites.md](venue-websites.md), [tdm-text-and-data-mining.md](tdm-text-and-data-mining.md)). Retention by the host doesn't matter for data that is public by design **[interpretation]**.
- Facts of class **non-commercial** (e.g. MusicBrainz genres and tags, once stored) may be shown and shared non-commercially. Anthropic training on them would be a commercial use outside our licence, so the host must not train on them: training setting off, no feedback (rule 4) **[interpretation]**.

### What the founder's Taste Profile means here
- Liked Artists, genres and past Concerts are the founder's own personal data, sent by the founder for their own use. GDPR's household exemption (Art. 2(2)(c)) covers the founder's own processing; Anthropic processes what it receives as controller under its privacy policy. Listening taste can hint at special categories ([user-data-exports-gdpr.md](user-data-exports-gdpr.md)), so sending it is the founder's informed choice for themselves alone **[interpretation]**.

### MCP rules
The Stagepoi MCP server can't tell which host or model will read its answers, so every tool follows these rules for every client. MCP tickets of spec #85 cite them by number.

1. **Only allowlisted Concert facts leave the server.** Allowed: Concert title, local date, start, doors and end, Lifecycle Status, Open Stage and Lineup TBA flags, place description and coordinates, Artist names and External Link URLs, Venue (name, address, coordinates, City), Ticket Offers (seller, link, price, currency, availability), source URL, poster URL as a link only, Source Tag text (short labels as the Source gives them), Review Status, and the Concert's ID. Each fact comes with its Source (slug and URL) and licence class.
2. **Never returned**: Fetch bodies and headers, a Listing's description, the LLM judge's reason (`concert_pair.judgement_reason`), and `listing.extraction_error`. These are Source content or model text written from it, and may quote it. Review reasons go out without the judge's sentence: cut the text after "the LLM judge is unsure:" and "says the LLM judge:".
3. **Taste Profile: the founder's own only.** A tool may receive the founder's liked Artists, genres and past Concerts (typed or from the local file) and echo them in its reasons. Past Concerts as free text name no other person (no "went with …"). No other person's taste or attendance data goes to any host or chat model until the app phase brings consent and a processor with a DPA.
4. **Host settings.** Use Claude Code or Claude Desktop as Stagepoi's MCP host only with "data use for model improvement" off (consumer accounts) or under the Commercial Terms (API key, Team, Enterprise). Never use `/feedback`, `/bug`, `/share`, thumbs up/down or a survey's transcript upload in a session that called Stagepoi tools.
5. **Source content stays out of host sessions.** Don't open Fetches, raw emails or Source pages in the same Claude Code session as a way around rule 2; the host has no ZDR.

## Data region
- Data goes "to our servers in the US, or to other countries outside the EEA" ([privacy policy](https://www.anthropic.com/legal/privacy) §5). `inference_geo` offers only `global` and `us`. There is **no EU-only option** ([data residency](https://platform.claude.com/docs/en/manage-claude/data-residency)).

## What we may store
- Model outputs are Stagepoi's own extracted facts (**open**) **[interpretation]**.

## Attribution / display
- n/a

## Open doubts / unverified
- **Resolved, flagged content**: "if a chat or session is flagged, Anthropic may retain inputs and outputs for up to 2 years", even under zero data retention ([API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). "Retained data is never used for model training without your express permission."
- **Resolved, zero data retention**: no self-serve option. "To request ZDR for your organization, contact the Anthropic sales team." No eligibility rules for individuals are published. It covers the Messages and token-counting APIs, not Batch or Files.
- **Resolved, which terms apply**: the [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) (2025-10-08) say "Our Commercial Terms of Service govern your use of any Anthropic API key". So API use falls under the Commercial Terms, even for a private person.
- **Through OpenRouter**: Claude on Bedrock or Google Cloud (Google managed) has "the cloud provider" as data processor (same page). OpenRouter's ZDR filter keeps those endpoints, so Claude may be usable that way; see [openrouter.md](openrouter.md).
- Pin `claude-haiku-5-5`. It is a pinned snapshot, released 2026-10-07, retired "not sooner than October 7, 2027" ([model page](https://platform.claude.com/docs/en/models/haiku-5-5/overview)). It is not on the list of "Covered Models" that have a mandatory 30-day minimum retention ([support](https://support.claude.com/en/articles/15425695)).

- **MCP host, not read**: the privacy center articles on consumer retention and flagged content (privacy.claude.com was unreachable from the session on 2026-12-16). The retention figures above come from the Claude Code data usage page instead. Claude Desktop is assumed to follow the same consumer or commercial terms as the account it runs under; the [local MCP servers article](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) doesn't say what is sent **[interpretation]**.

## Evidence
- Primary sources linked inline above, read 2026-11-30 (API) and 2026-12-16 (MCP host).
- [ai-engineering-stack.md](../research/ai-engineering-stack.md) §4 (pricing)
