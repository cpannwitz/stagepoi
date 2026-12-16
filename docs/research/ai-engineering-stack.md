# AI engineering stack: research notes

Researched 2026-11-27. Each claim cites the page or registry entry that owns it. Package versions and dates come from the npm registry (`registry.npmjs.org/<pkg>`) and repo state from the GitHub API, both queried on 2026-11-27. **[unverified]** marks anything I could not confirm against a primary source. **[estimate]** marks my own arithmetic.

## TL;DR

- **Call layer: Vercel AI SDK 7 (`ai@7.0.183`).** `generateText` with `Output.object({ schema })` gives schema-validated extraction with one API for every provider: Google, Anthropic, OpenAI, Mistral, Groq and Cerebras (first-party packages), OpenRouter (`@openrouter/ai-sdk-provider`) and Ollama (two community packages). It has no agent runtime, which a batch pipeline does not need. Mastra, LangGraph.js and the OpenAI Agents SDK are agent frameworks and solve problems this pipeline does not have.
- **Tracing and evals: Langfuse.** Its free cloud tier (50k units/month, EU region) covers this volume many times over. The core is MIT, so it can be self-hosted later. AI SDK 7 has a first-party integration (`@langfuse/vercel-ai-sdk`), and `langfuse.experiment.run()` handles dataset runs that compare models.
- **Evalite is dead.** Its repo was archived (GitHub API, checked 2026-11-27), and the README says "Evalite is no longer maintained. The recommended replacement is Langfuse." Don't build on it.
- **Evals: Vitest plus Langfuse experiments.** Vitest golden-file tests cover the deterministic parsers. A small TS script runs the hand-labelled set through `langfuse.experiment.run()` once per model or parser, using hand-written field-level scorers (with `autoevals` JSONDiff where it helps). promptfoo is the strongest standalone alternative, but it is now owned by OpenAI and centred on YAML.
- **Models: the cheapest are now very cheap.** Claude Haiku 5.5 costs $0.10/$0.50 per M tokens, gpt-5-nano $0.05/$0.40, gpt-oss-20b on OpenRouter $0.03/$0.13, and Gemini 2.5 Flash-Lite $0.10/$0.40, with a free tier. Even if all 30 venues went through an LLM every day, the bill stays at **about $1–4/month** [estimate]. The realistic case is **well under $1/month**.
- **Later:** pgvector (in the existing Postgres) with a multilingual embedding model for artist matching and semantic search, the MCP TS SDK v2 (`@modelcontextprotocol/server`) for the MCP server, and Langfuse prompt management. Add a reranker only if retrieval quality demands one.

---

## 1. LLM call layer

| Option | What it is | Version / date | Structured output | Providers | Fit for batch extraction |
|---|---|---|---|---|---|
| **Vercel AI SDK** (`ai`) | Provider-agnostic TS toolkit: `generateText`, `streamText`, tools, embeddings, telemetry hooks. Apache-2.0. | `7.0.183`, 2026-11-26. 7.0.0 shipped 2026-06-25. v6 and v5 still get patches (`ai-v6` tag `6.0.338`) [npm] | `generateText({ output: Output.object({ schema }) })`, plus `Output.array`, `Output.choice` (for "is this a music event") and `Output.json`. Throws `NoObjectGeneratedError` on invalid output. Zod, Valibot and JSON Schema are supported [1]. v7 removed `experimental_output` in favour of `output` [2] | First-party `@ai-sdk/google`, `/anthropic`, `/openai`, `/mistral`, `/groq` (v4.x) and `/cerebras` (v3.x) [npm]. OpenRouter: `@openrouter/ai-sdk-provider@3.1.0`, peer `ai ^7` [npm, 3]. Ollama: `ollama-ai-provider-v2@4.1.0` (peer `ai ^7`) or `ai-sdk-ollama@4.6.3`, built on the official `ollama` client [npm, 4] | **Best fit.** A thin layer with no runtime to host, and switching models is a one-line change, which is what a model comparison needs. v7 requires **Node 22+** and is **ESM-only** [2] |
| **Mastra** (`@mastra/core`) | "A TypeScript framework for building AI agents and applications": agents, tools, memory, workflows, a local Studio UI [5]. Ships Postgres/vector storage (`@mastra/pg`), evals (`@mastra/evals`) and a Langfuse exporter (`@mastra/langfuse`) [npm] | `1.86.0`, 2026-11-25 [npm] | Through its agent API. It builds on the AI SDK provider spec: `@mastra/core` depends on `@ai-sdk/provider` v5/v6/v7 [npm] | Model strings like `provider/model` [5] | Overkill for now. Worth a look later if the backend grows agentic features. License is Apache-2.0 except `ee/` directories [GitHub LICENSE] |
| **LangChain.js** (`langchain`) | Higher-level agent framework with integrations for models, tools and agent loops [6] | `1.6.8`, 2026-11-24 [npm] | Yes, via its own abstractions **[not checked in detail]** | Many | Brings in a large set of abstractions that this pipeline does not need |
| **LangGraph.js** (`@langchain/langgraph`) | "Low-level orchestration framework and runtime for long-running, stateful agents": graph of state, nodes and edges, durable execution, human-in-the-loop [6]. **It is orchestration, not observability.** Observability is LangSmith, a separate product [6] | `1.7.5`, 2026-11-17 [npm] | Delegates to the model layer | Via LangChain integrations | Not needed. The pipeline is a linear batch job, and Postgres plus a cron already provide durable state |
| **OpenAI Agents SDK** (`@openai/agents`) | Agents, handoffs, guardrails, sessions, tracing (`OpenAITracingExporter`). Has an "AI SDK Integration" extension for non-OpenAI models [7] | `0.22.0`, 2026-11-12, still pre-1.0 [npm] | Yes **[not checked in detail]** | OpenAI-first | Not a fit: agent-centric and OpenAI-first |
| **Plain provider SDKs** | `@google/genai`, `@anthropic-ai/sdk`, `openai` | n/a | Each provider has its own schema mode | One provider each | Fine for a single provider. Comparing models then needs your own adapter layer, which is exactly what the AI SDK already is |

**Verdict:** use the AI SDK. Every decision this pipeline makes (extract, classify, judge a duplicate) is one stateless call with a schema, which `generateText` plus `Output` covers. For local testing, Ollama's `format` parameter constrains output to a JSON schema, but Ollama says to validate in code anyway and to put the schema in the prompt. Its cloud does not support structured outputs [8].

## 2. Observability and tracing

| Tool | What it is | Free cloud tier | Self-host | TS / AI SDK integration |
|---|---|---|---|---|
| **Langfuse** | Open-source LLM engineering platform: tracing, prompt management, datasets, experiments, LLM-as-judge, annotation queues. **Acquired by ClickHouse, Inc. (announced 2026-01-16).** Core stays MIT, and Cloud keeps running [9, 10] | **Hobby: 50k units/month, 30 days data access, 2 users, all features with limits, ingestion 1,000 req/min, no card. US, EU or JP region.** Core: $29/month for 100k units, then $8/100k [11]. One unit = each trace, observation or score [12] | Free. Web and worker containers plus Postgres, ClickHouse, Redis/Valkey and S3. Langfuse calls Docker Compose "local/testing only" [13]. The Evalite README cites 4 cores and 16 GiB RAM for the VM [14]. MIT outside `ee/` dirs [GitHub LICENSE] | `@langfuse/otel` `LangfuseSpanProcessor` on the OTel `NodeSDK`. For **AI SDK 7**, add `registerTelemetry(new LangfuseVercelAiSdkIntegration())` from `@langfuse/vercel-ai-sdk`. On v6, pass `experimental_telemetry: { isEnabled: true }` per call. The docs pin `@opentelemetry/sdk-node` to `>=0.202.0 <0.300.0` [15], but npm latest is `0.301.2`, so pin it on purpose. All `@langfuse/*` at `6.1.1`, 2026-11-03 [npm] |
| **LangSmith** | LangChain's tracing, eval and prompt platform, framework-agnostic [6] | Developer: 1 seat, 5k base traces/month, 14-day retention for base traces [16] | **Enterprise only** (sales) [16] | `langsmith@0.14.0` [npm]. AI SDK wrapper **[not checked]** |
| **Arize Phoenix** | Open-source tracing, evals, datasets, experiments and prompt management, built on OpenTelemetry/OpenInference [17] | Arize AX Free: 25k spans/month, 1 GB, 15-day retention [18] | **Free, "no feature limitations"**, Docker image `arizephoenix/phoenix` [17]. **Elastic License 2.0** (you can't offer it as a hosted service; fine for own use) [GitHub LICENSE] | `@arizeai/phoenix-otel@3.1.1`, `@arizeai/openinference-vercel@3.3.6` [npm] |
| **Braintrust** | Hosted eval and observability platform; maintains `autoevals` | Starter: 1 GB processed data, 10k scores, 14-day retention, unlimited users [19] | Enterprise only [19] | `braintrust@3.44.0` [npm] |
| **Helicone** | Proxy/gateway-style request logging | Hobby: 10k requests/month, 7-day retention, 1 seat [20]. Banner: "Helicone is now part of Experiential Labs" [20] | Repo is Apache-2.0 [GitHub]. The pricing page lists on-prem under Enterprise only [20] | Proxy base URL **[not checked]** |
| **OpenLLMetry** (Traceloop) | OTel auto-instrumentation for LLM SDKs that exports to any OTel backend | n/a (library) | n/a | `@traceloop/node-server-sdk@0.27.0`, last published **2026-06-01**. JS repo last pushed 2026-06-18 [npm, GitHub]. Looks slow-moving. Redundant with the AI SDK's built-in OTel (`@ai-sdk/otel`) [2] |

**Verdict:** Langfuse Cloud Hobby in the EU region now, and self-host later only if you want the learning exercise. [estimate] One extraction trace ≈ 1 trace + 1–3 observations + 1–3 scores ≈ 5 units. 900 calls/month ≈ 4.5k units, and an eval comparison of 100 items × 5 configs ≈ 2–3k units, both far under 50k. Phoenix is the self-host-first alternative and is lighter to run than Langfuse's ClickHouse stack **[unverified: Phoenix resource needs]**. Note the ELv2 license.

## 3. Evals

| Option | Status | Shape | Fit |
|---|---|---|---|
| **Evalite** | **Deprecated and archived.** `latest` is 0.19.0 (2025-11-06), and the `1.0.0-beta.16` beta never shipped [npm, 14] | Vitest-style `evalite()` files with a local UI | **Don't adopt.** Its README has a migration table to Langfuse [14] |
| **Langfuse datasets and experiments** | Active (`@langfuse/client@6.1.1`) | `langfuse.experiment.run({ name, data, task, evaluators, runEvaluators, maxConcurrency })` with local data, or `dataset.runExperiment()` on a stored dataset (supports versioned datasets) [21]. `createEvaluatorFromAutoevals()` wraps autoevals scorers [21] | **Good fit.** Run once per model or parser, then compare runs in the UI. There is no CLI, file discovery or score threshold, so write a script and set the exit code yourself [14] |
| **promptfoo** | Active (`0.126.0`, 2026-11-18, MIT). **OpenAI announced its acquisition on 2026-03-09** and said it expects to continue the open-source project [22] | Declarative config, matrix over providers × test cases, runs locally [23]. TS custom providers via `file://` with a `callApi` method [24] | Strong for "N models × M cases" tables without a server. Wrapping AI SDK code in a custom provider adds glue, and its centre of gravity is now red-teaming [22, 23] |
| **autoevals** (Braintrust) | Active (`0.5.0`, 2026-11-19, MIT) [npm] | Scorer library: heuristic (**JSON diff**, exact match, Levenshtein, numeric diff), LLM-judge and RAG scorers, with TS support [25] | Use as building blocks inside the Langfuse evaluators |
| **Plain Vitest** | `vitest@5.1.2`, 2026-11-25 [npm] | Golden fixtures (`html → expected Listing[]`) with snapshot or deep-equal tests | **Best fit for deterministic parsers.** Fast, free, runs in CI |

**What fits Stagepoi's eval set** (hand-labelled extraction + dedupe, comparing parsers and models):

1. **Fixtures in the repo.** Store each source's raw input (HTML or `.eml`) next to its hand-labelled expected `Listing[]` as JSON. Dedupe cases are pairs labelled `same` or `different`.
2. **Vitest** runs every deterministic parser against its fixtures on every commit.
3. **`evals/run.ts`** loops over `[parser, gemini-flash-lite, haiku-5.5, gpt-oss-20b, ollama/…]` and calls `langfuse.experiment.run()` once per config with field-level evaluators: per-field exact match on date, time, venue and title (normalised), recall and precision on the set of listings, and precision/recall for dedupe. Write these by hand in about 30 lines, because generic LLM judges are a poor fit for structured fields.
4. Use an LLM to draft labels for new fixtures, then correct them by hand. Never score a model against labels it drafted itself.

## 4. Cheap hosted models (prices per 1M tokens, USD, standard tier, checked 2026-11-27)

| Model | Input | Output | Batch (in/out) | Free tier | Source |
|---|---|---|---|---|---|
| **gemini-2.5-flash-lite** | $0.10 | $0.40 | $0.05 / $0.20 | **Yes. Free-tier content is used to improve Google products** | [26] |
| gemini-3.1-flash-lite | $0.25 | $1.50 | $0.125 / $0.75 | Yes (same caveat) | [26] |
| gemini-3.5-flash-lite | $0.30 | $2.50 | $0.15 / $1.25 | Yes (same caveat) | [26] |
| gemini-3.6 / 3.8-flash | $0.75 | $3.75 (doubles 2027-01-01) | $0.375 / $1.875 | Yes (same caveat) | [26] |
| **Claude Haiku 5.5** (prompts ≤100k tokens) | $0.10 | $0.50 | $0.05 / $0.25 | Credits for new accounts only | [27] |
| Claude Haiku 4.5 | $1.00 | $5.00 | $0.50 / $2.50 | – | [27] |
| **gpt-5-nano** | $0.05 | $0.40 | $0.025 / $0.20 | – | [28] |
| gpt-6-luna | $0.10 | $0.50 | $0.05 / $0.25 | – | [28] |
| gpt-5-mini | $0.25 | $2.00 | $0.125 / $1.00 | – | [28] |
| **Mistral Small 4** | $0.15 | $0.60 | 50% off [29] | Training opt-out on Free plan; no free API tier stated [29] | [30] |
| Ministral 3 8B / 3B | $0.15 / $0.10 | $0.15 / $0.10 | – | – | [30] |
| **openai/gpt-oss-20b** (OpenRouter) | $0.03 | $0.13 | – | – | [31] |
| openai/gpt-oss-120b (OpenRouter) | $0.05 | $0.25 | – | – | [31] |
| gpt-oss-20b / 120b (Groq) | $0.075 / $0.15 | $0.30 / $0.60 | – | Base limits 30 RPM, 1k RPD, 8k TPM, 200k TPD (page labels them "Developer plan") [32] | [33] |
| Cerebras: gpt-oss-120b, qwen-3.8-27b | **[unverified: pricing table did not render]** | | | $5 one-time credit, expires after 30 days; not a permanent free tier [34] | [35] |
| OpenRouter `:free` models (14 listed, e.g. `nvidia/nemotron-3.5-super-vl:free`) | $0 | $0 | – | 20 RPM; 50 req/day, or 1,000/day after ≥$10 lifetime credit purchases [36] | [31] |

OpenRouter passes provider list prices through and charges a **5.5% fee on credit purchases** [37]. Its models API also lists `google/*`, `anthropic/claude-haiku-5.5` and `openai/gpt-5-nano` at the same prices as first-party [31], so a single key can cover the whole comparison.

Caveats:
- **German HTML quality is unverified for every model above.** Your own eval set decides this, not price lists.
- Reasoning models such as the gpt-5 family bill reasoning tokens as output **[unverified on the pricing page]**. Set the lowest reasoning effort for extraction.
- The newer Claude tokenizer (4.7 and later) produces about 30% more tokens for the same text [27].
- The Gemini free tier trains on your data [26]. That is fine for public venue HTML, but not for private newsletters if they hold personal data.
- `gemini-2.5-flash` is deprecated and routes to `gemini-3.5-flash-lite` from 2026-12-01 [26]. Pin model IDs.

### Monthly cost estimate [estimate]

Assumptions: HTML is cleaned to the main content or Markdown before the call, so about **8k input tokens** per call, and **1.5k output tokens** (a JSON list of listings). Hashing page content and skipping unchanged pages cuts calls further.

| Scenario | Calls/month | Tokens in / out | gpt-oss-20b (OR) | gpt-5-nano | Haiku 5.5 | Gemini 2.5 Flash-Lite | Gemini 3.1 Flash-Lite |
|---|---|---|---|---|---|---|---|
| Realistic: ~10 LLM calls/day (fallback venues, newsletters, classify/dedupe) | 300 | 2.4M / 0.45M | $0.13 | $0.30 | $0.47 | $0.42 (or $0 on the free tier) | $1.28 |
| Worst case: all 30 venues every day | 900 | 7.2M / 1.35M | $0.39 | $0.90 | $1.40 | $1.26 | $3.83 |

The Batch API (Anthropic, OpenAI, Google) halves these prices, and a nightly batch job tolerates the latency [26, 27, 28]. **Budget: < $1/month realistic, < $5/month worst case**, plus the eval runs (a 100-item × 5-model comparison ≈ 0.8M input tokens ≈ cents).

## 5. Later-phase tools

| Tool | What it is | Where it fits in Stagepoi | Cost / TS |
|---|---|---|---|
| **pgvector** | Postgres extension for vector similarity: HNSW and IVFFlat indexes; `vector` up to 2,000 dims, `halfvec` up to 4,000; hybrid search with full-text search [38] | Artist matching (embed normalised artist names and bios, nearest-neighbour candidates, then an LLM judges ambiguous cases) and semantic search over listings. It lives in the existing DB, so no new service | Free. Latest tag `v0.8.7` [GitHub]. Node helper `pgvector@0.3.1` [npm]. With approximate indexes, filtering happens *after* the index scan, so enable iterative index scans for filtered queries [38] |
| **Embedding models (hosted)** | `text-embedding-3-small` $0.02/M [28]; `gemini-embedding-001` $0.15/M and `gemini-embedding-2` $0.20/M (both free on the free tier) [26]; Mistral Embed $0.10/M [30]; `voyage-4-lite` $0.02/M with **200M free tokens** [39] | Thousands of artists × ~50 tokens ≈ nothing. Free tiers cover it | AI SDK `embed` / `embedMany` via providers. Checked with OpenRouter on 2026-12-16, and `baai/bge-m3` pinned: see [embedding-models.md](embedding-models.md) |
| **Embedding models (local)** | `bge-m3` on Ollama: 567M params, 1.2 GB, 100+ languages, 8k context [40] | Fits the M2 Pro 16 GB for testing, and handles German well **[unverified: quality]** | Free |
| **Rerankers** | Voyage `rerank-3-lite` $0.02/M tokens with 200M free [39]; Cohere Rerank has free but rate-limited trial keys that are not for production [41] | Only for RAG over many listings when top-k precision matters. Skip until retrieval evals say it's needed | – |
| **MCP TypeScript SDK** | **v2 is the stable line**: `@modelcontextprotocol/server` and `@modelcontextprotocol/client` `2.4.0` (2026-10-23), implementing the 2026-07-28 spec. Standard Schema tool schemas (Zod v4, Valibot, ArkType), with middleware for Node/Express/Fastify/Hono. v1 (`@modelcontextprotocol/sdk@1.32.2`) gets fixes for ≥6 months after 2026-07-27 [42] | The MCP server exposing "upcoming gigs" queries. **Start on v2** | MIT/Apache [npm, 42] |
| **Prompt management** | Langfuse prompts: versioned prompts fetched at runtime, linked to traces. Included in all tiers ("all platform features") [11] | Once prompts change more often than code. Until then, prompts in git are simpler | Free in Hobby |

---

## Recommended minimal stack (now)

1. **`ai@7` + `@ai-sdk/google` + `@openrouter/ai-sdk-provider` + `ollama-ai-provider-v2`**: one `generateText({ output: Output.object(...) })` call per extract, classify or dedupe decision, swappable across cheap cloud models and local Ollama.
2. **Zod schemas** for `Listing` and related types: one source of truth for validation, the LLM schema and DB input.
3. **Langfuse Cloud Hobby (EU)** via `@langfuse/otel` + `@langfuse/vercel-ai-sdk`: traces with cost and latency for every LLM call, for free.
4. **Vitest** golden fixtures for the deterministic parsers.
5. **`evals/run.ts`** with `langfuse.experiment.run()` and hand-written field scorers (autoevals JSONDiff optional): compares parsers and models on the hand-labelled set.
6. **Default model:** pick by eval. Start the comparison with Gemini 2.5 Flash-Lite (free tier for development), Claude Haiku 5.5 and gpt-oss-20b via OpenRouter.

## Later list

- pgvector + multilingual embeddings (bge-m3 locally, or a hosted model at ~$0.02/M) for artist matching and semantic search
- MCP server on `@modelcontextprotocol/server` v2
- Langfuse prompt management, once prompts churn
- Self-hosting Langfuse or Phoenix, as a learning exercise or for privacy
- A reranker, only if retrieval evals show a need
- Batch APIs, once volume grows
- Mastra, only if the backend grows real agent workflows. LangGraph.js likewise only for durable, human-in-the-loop agents

## Sources

1. AI SDK, Generating structured data: https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data
2. AI SDK, Migration guide 7.0: https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0
3. AI SDK, OpenRouter provider: https://ai-sdk.dev/providers/community-providers/openrouter
4. AI SDK, Ollama community providers: https://ai-sdk.dev/providers/community-providers/ollama
5. Mastra docs: https://mastra.ai/docs
6. LangGraph.js overview: https://docs.langchain.com/oss/javascript/langgraph/overview
7. OpenAI Agents SDK (JS): https://openai.github.io/openai-agents-js/
8. Ollama structured outputs: https://docs.ollama.com/capabilities/structured-outputs
9. Langfuse joins ClickHouse: https://langfuse.com/blog/announcing-acquisition (via search result; announced 2026-01-16)
10. ClickHouse acquires Langfuse: https://clickhouse.com/blog/clickhouse-acquires-langfuse-open-source-llm-observability (via search result)
11. Langfuse pricing: https://langfuse.com/pricing
12. Langfuse billable units: https://langfuse.com/docs/administration/billable-units
13. Langfuse self-hosting: https://langfuse.com/self-hosting
14. Evalite README (archived repo): https://github.com/mattpocock/evalite
15. Langfuse Vercel AI SDK integration: https://langfuse.com/integrations/frameworks/vercel-ai-sdk
16. LangSmith pricing: https://www.langchain.com/pricing
17. Phoenix self-hosting: https://arize.com/docs/phoenix/self-hosting
18. Arize pricing: https://arize.com/pricing/
19. Braintrust pricing: https://www.braintrust.dev/pricing
20. Helicone pricing: https://www.helicone.ai/pricing
21. Langfuse experiments via SDK: https://langfuse.com/docs/evaluation/experiments/experiments-via-sdk
22. OpenAI to acquire Promptfoo (2026-03-09): https://openai.com/index/openai-to-acquire-promptfoo/
23. promptfoo intro: https://www.promptfoo.dev/docs/intro/
24. promptfoo custom providers: https://www.promptfoo.dev/docs/providers/custom-api/
25. autoevals README: https://github.com/braintrustdata/autoevals
26. Gemini API pricing: https://aistudio.google.com/docs/pricing (redirect from ai.google.dev)
27. Claude pricing: https://platform.claude.com/docs/en/about-claude/pricing
28. OpenAI API pricing: https://developers.openai.com/api/docs/pricing
29. Mistral pricing (plans): https://mistral.ai/pricing
30. Mistral API pricing: https://docs.mistral.ai/inference/pricing
31. OpenRouter models API: https://openrouter.ai/api/v1/models (queried 2026-11-27)
32. Groq rate limits: https://console.groq.com/docs/rate-limits
33. Groq models: https://console.groq.com/docs/models
34. Cerebras rate limits: https://inference-docs.cerebras.ai/support/rate-limits.md
35. Cerebras models: https://inference-docs.cerebras.ai/models/overview
36. OpenRouter limits: https://openrouter.ai/docs/api/reference/limits
37. OpenRouter pricing: https://openrouter.ai/pricing
38. pgvector README: https://github.com/pgvector/pgvector
39. Voyage AI pricing: https://docs.voyageai.com/docs/pricing
40. Ollama bge-m3: https://ollama.com/library/bge-m3
41. Cohere pricing: https://cohere.com/pricing
42. MCP TypeScript SDK README: https://github.com/modelcontextprotocol/typescript-sdk
