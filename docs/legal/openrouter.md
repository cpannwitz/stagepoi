# OpenRouter

- **Status:** `usable: processor` for all Source content (public Venue pages, eval inputs, newsletters), **only with the "ZDR only" setup below**, and only for a model that has a ZDR endpoint
- **Last checked:** 2026-11-30 · **Recheck by:** 2027-05-30 (+6 months)

## What we use it for
The only hosted route for Source content to an LLM (VISION.md, LLM gate). Candidate model `openai/gpt-oss-20b` ($0.03/$0.13 per M tokens). The same key reaches other candidates where they have ZDR endpoints.

The chat model of `pnpm chat` (spec #85): an MCP client of the Stagepoi MCP server whose agent loop calls a pinned model through OpenRouter.

Also the embedding model for semantic search (spec #92). It embeds allowlisted Concert facts only (title, Artists, Venue, Source Tags), which is less than the Source content this file already allows.

## Embedding model
- **Pinned: `baai/bge-m3`**, 1,024 dims (`vector(1024)` in pgvector), $0.01 per M tokens. Comparison and reasons: [embedding-models.md](../research/embedding-models.md).
- **ZDR status: has ZDR endpoints, no Safety Retention.** The public ZDR endpoint list ([endpoints/zdr](https://openrouter.ai/api/v1/endpoints/zdr), queried 2026-12-16) lists it on DeepInfra (fp32) and Parasail, both with `safety_retention: false`. Test calls with `zdr: true` on 2026-12-16 were served by both, and they return the same vectors (cosine 0.999999), so routing may switch between them.
- **Send `zdr: true` as `extraBody: { provider: { zdr: true } }`.** The embedding model's typed `provider` option has no `zdr` field (`@openrouter/ai-sdk-provider` 3.1.0). The request body then carries `"provider":{"zdr":true}` (checked).
- **Out for embeddings:** Google's `gemini-embedding-001` and `gemini-embedding-2` (Vertex endpoints with Safety Retention only), and Voyage (`mongodb/voyage-4*`, no ZDR endpoint). With "ZDR only" and `zdr: true`, OpenRouter refused the two tested, `google/gemini-embedding-001` and `mongodb/voyage-4-lite` ("No endpoints found matching your data policy (Zero data retention)").

## Contract
- **Terms** and **privacy policy**, both last updated 2026-08-31 ([terms](https://openrouter.ai/terms), [privacy](https://openrouter.ai/privacy)). OpenRouter, Inc. is in New York. New York law applies, with binding arbitration. You must be 18 or older. "The Service allows creation of two account types: organizational accounts and individual accounts" (Terms §3.1).
- **DPA** (2026-08-26, [DPA](https://openrouter.ai/data-processing-agreement)) covers "the individual or entity that accepts or otherwise agrees to the Agreement". It "becomes effective when Customer accepts", and the Terms (§10.2) say "The DPA is incorporated by reference into, and made a part of, these Terms". §10.2 points organisations and commercial users to it, but does not limit it to them. So it covers an individual account too **[interpretation]**. It includes SCCs Module 2 (Irish law) and a UK addendum.
- **Hosting and sub-processors**: "Google Cloud Platform hosting in US regions; data at rest is region-restricted", logging via Datadog, and Cloudflare for WAF and DDoS protection (DPA Schedule 2). The [trust center](https://trust.openrouter.ai/) list does not render as text. Its preview shows Customer.io, Coinbase, Cloudflare, ClickHouse and Clerk. Model providers are excluded from the sub-processor notice (DPA §5.2). Their handling is governed by the ZDR tier instead.

## Allowed
- **OpenRouter itself keeps no content**: "OpenRouter does not store your prompts or responses, unless you opt in" ([data collection](https://openrouter.ai/docs/guides/privacy/data-collection)). It keeps metadata such as token counts and latency. "OpenRouter does not use your Inputs or Outputs for model training" (privacy policy).
- **Routed providers** fall into three tiers: zero data retention (ZDR), Safety Retention (no training, but flagged content may be kept, e.g. Google "for up to 90 days"), and Retention/Training. Only ZDR meets ADR 0005.
- **All Source content, newsletters included**, with this setup:
  1. In [privacy settings](https://openrouter.ai/settings/privacy), set **"ZDR only"** for every model group (Anthropic, OpenAI, Google, SpaceXSI, all other models). Self-serve accounts allow Safety Retention by default: "If you haven't chosen, self-serve accounts allow Safety Retention and enterprise accounts use ZDR only" ([ZDR](https://openrouter.ai/docs/guides/features/zdr)).
  2. Keep both opt-ins off: "Private Input & Output Logging" and "OpenRouter Use of Inputs/Outputs". The second one trades the right to "improve the product" for a 1% discount ([data collection](https://openrouter.ai/docs/guides/privacy/data-collection)).
  3. Send `provider: { zdr: true }` on every request as well. With it, "the request will only be routed to ZDR endpoints". It fails if the model has none, so a missing ZDR endpoint can't leak content.
- **CSAM screening** runs on all traffic, ZDR included. "Content flagged as potential CSAM may be retained for human review, reporting, and preservation where required by law" ([ZDR](https://openrouter.ai/docs/guides/features/zdr), [announcement 2026-10-27](https://openrouter.ai/blog/announcements/csam-screening)). Reports to NCMEC are kept for one year. We accept this: it is legally required, it touches only content flagged as CSAM, and Venue pages and newsletters can't plausibly be flagged **[interpretation]**.

## Forbidden / restricted
- Source content through any endpoint that is not ZDR, including Safety Retention.
- **Google models**: "Starting October 18, 2026, Google requires Safety Retention for Google models served through Vertex", and the ZDR filter "Removes AI Studio endpoints" ([ZDR](https://openrouter.ai/docs/guides/features/zdr)). Gemini is therefore out for Source content.
- **Anthropic models**: the ZDR filter "Removes first-party Anthropic endpoints (Bedrock and Vertex remain available)". Claude Haiku 5.5 is reachable through a Bedrock ZDR endpoint (tested, see below).
- `:free` models: no data policy for them was found. Never use them for Source content.
- `data_collection: "deny"` ("use only providers which do not collect user data") does not say whether it excludes Safety Retention endpoints. Don't rely on it; rely on "ZDR only".
- 5.5% fee on credit purchases.

## As chat model for `pnpm chat` (MCP client)
Checked 2026-12-16 against this file's 2026-11-30 reading; openrouter.ai was unreachable from that session, so nothing here was re-read.
- **What the model receives**: the founder's question, the conversation so far, and every MCP tool result the loop feeds back. The MCP server follows the [MCP rules](anthropic.md#mcp-rules) for every client, so the same allowlisted Concert facts reach the chat model as reach an MCP host.
- **Concert facts**: allowed. They are Stagepoi's own published facts, not Source content, and ZDR is stricter than they need.
- **The founder's Taste Profile**: allowed, with the "ZDR only" setup above and `provider: { zdr: true }` on every chat request. OpenRouter acts as processor under its DPA (SCCs Module 2, controller to processor), keeps no prompts or responses unless opted in, and the ZDR endpoint keeps nothing. The founder sends their own data for their own use **[interpretation]**. See [user-data-exports-gdpr.md](user-data-exports-gdpr.md).
- **Rules for the chat loop**: pin the model ID; send `zdr: true` on every request, so a model without a ZDR endpoint fails instead of leaking; never use a `:free` model; keep both logging opt-ins off. MCP rule 3 holds here too: no other person's taste data.

## Data region
- The default route goes to US providers, under the SCCs.
- In-region routing ([eu.openrouter.ai](https://openrouter.ai/docs/guides/features/in-region-routing)) keeps prompts and completions in Europe. It needs the Business plan: an 8% fee instead of 5.5%, "No monthly minimum, no seat license, no contract" ([business](https://openrouter.ai/business)). Whether an individual account can upgrade is not stated; the settings page shows it. EU endpoints: gpt-oss-20b only on Amazon Bedrock, Claude Haiku 5.5 on Vertex and Bedrock, Gemini 2.5 Flash-Lite none. Not needed for ADR 0005, which asks for no training and no retention, not EU residency.

## What we may store
- Model outputs as Stagepoi's extracted facts (**open**) **[interpretation]**.

## Attribution / display
- n/a

## Open doubts / unverified
- **Resolved, ZDR endpoints** (test requests with `provider: { zdr: true }` and a synthetic prompt, 2026-11-30, #21): `openai/gpt-oss-20b` was served by Amazon Bedrock, `openai/gpt-oss-120b` by Crusoe, and `anthropic/claude-haiku-5.5` by Amazon Bedrock. All three are usable. Routing can change, but `zdr: true` fails closed.
- **Resolved, ZDR for embeddings** (test requests through the AI SDK, 2026-12-16, #106): `baai/bge-m3` was served by Parasail and DeepInfra, and eight more models in [embedding-models.md](../research/embedding-models.md) by their ZDR endpoints. `google/gemini-embedding-001` and `mongodb/voyage-4-lite` were refused. So the embeddings endpoint fails closed like the chat endpoint.
- **Resolved, account-wide "ZDR only" is on**: `google/gemini-2.5-flash-lite` without the `zdr` flag was refused with HTTP 404, "ZDR violation (account settings): 1 endpoint excluded".
- The full sub-processor list (the trust center does not render as text).
- The provider retention table on the provider-logging page did not render.

## Evidence
- Primary sources linked inline above, read 2026-11-30. The ZDR guide, the ZDR endpoint list and the embeddings API reference were read again on 2026-12-16 for the embedding model; the terms, privacy policy and DPA were not.
- [embedding-models.md](../research/embedding-models.md) (embedding models, ZDR endpoints, test calls)
- [ai-engineering-stack.md](../research/ai-engineering-stack.md) §4 (pricing)
