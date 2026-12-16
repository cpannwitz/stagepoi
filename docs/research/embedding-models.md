# Embedding models on OpenRouter

Researched 2026-12-16 for #106 (spec #92, semantic search). I queried OpenRouter's embedding model list, its ZDR endpoint list and each model's endpoint list on that day, and made live test calls through the AI SDK with ZDR enforced. Each claim cites its source. **[unverified]** marks anything I could not confirm against a primary source. **[estimate]** marks my own arithmetic.

## In short

- **Pinned model: `baai/bge-m3`.** It has 1,024 dims, costs $0.01 per M tokens and has an 8,192-token context. Its makers say it supports "more than 100 working languages", German included, and it needs no query instruction. Two providers serve it with ZDR (DeepInfra and Parasail), and both returned the same vectors. It fits pgvector's plain `vector` type, whose HNSW index allows up to 2,000 dims, so `halfvec` isn't needed. It is open-weight and also runs locally on Ollama, so experiments can use the same model.
- **The AI SDK 7 embedding interface works with OpenRouter.** `createOpenRouter(...).textEmbeddingModel(id, ...)` with `embed` / `embedMany` from `ai` returned vectors, token usage, the serving provider and the cost in USD. There is one catch: the typed `provider` option of `textEmbeddingModel` has no `zdr` field, so send `zdr: true` through `extraBody` (see [AI SDK interface](#ai-sdk-interface)).
- **ZDR fails closed for embeddings too.** With `zdr: true` and the account set to "ZDR only", `google/gemini-embedding-001` and `mongodb/voyage-4-lite` were refused with "No endpoints found matching your data policy (Zero data retention)".
- **Runners-up for the retrieval evals** (spec #92, user story 13): `qwen/qwen3-embedding-4b` (2,560 dims, so `halfvec`) and `openai/text-embedding-3-small` (1,536 dims). Only the eval set can show whether either beats bge-m3 on Stagepoi's Concerts.

## Comparison

OpenRouter lists 43 embedding models [1]. The table below covers the ones that handle German text. English-only and code models are listed after it. Prices are OpenRouter's per M input tokens [1]. "ZDR endpoints" come from the public ZDR endpoint list [2], where "Safety Retention" marks endpoints that `"ZDR only"` excludes [3]. "Test" is the live call described [below](#live-test-2026-12-16).

| Model ID | $/M tokens | Dims | Context (tokens) | Multilingual / German claim | ZDR endpoints | Test |
|---|---|---|---|---|---|---|
| **`baai/bge-m3`** | **0.01** | **1,024** [4, 5] | 8,192 [4] | "more than 100 working languages"; "no longer requires adding instructions to the queries" [5] | DeepInfra (fp32), Parasail | ✅ 1,024 dims, served by both |
| `qwen/qwen3-embedding-8b` | 0.01 | 4,096, MRL [6] | 32k [6] | "over 100 languages"; "No.1 in the MTEB multilingual leaderboard (as of June 5, 2025, score 70.58)"; queries need a task instruction [6] | DeepInfra, Nebius, PrimeIntellect | ✅ 4,096 dims |
| `qwen/qwen3-embedding-4b` | 0.02 | 2,560, MRL [6] | 32k [6] | as 8B; queries need a task instruction [6] | DeepInfra, PrimeIntellect | ✅ 2,560 dims |
| `intfloat/multilingual-e5-large` | 0.01 | 1,024 [7] | 512 [1] | "over 90 languages" [4] | DeepInfra (fp32) | ✅ 1,024 dims |
| `perplexity/pplx-embed-v1-0.6b` | 0.004 | 1,024 (test) | 32k [1] | not stated in [4] | Perplexity (int8) | ✅ 1,024 dims |
| `perplexity/pplx-embed-v1-4b` | 0.03 | not tested | 32k [1] | not stated in [4] | Perplexity (int8) | – |
| `perplexity/pplx-embed-v2-context-0.6b` / `-9b` | 0.02 / 0.12 | not tested | 32k [1] | not stated in [4]; requires `input_type` [8] | Perplexity (int8) | – |
| `openai/text-embedding-3-small` | 0.02 | 1,536 (test) | 8,192 [1] | not stated in [4] | Azure | ✅ 1,536 dims |
| `openai/text-embedding-3-large` | 0.13 | 3,072 **[unverified]** | 8,192 [1] | "most capable embedding model for both english and non-english tasks" [4] | Azure | – |
| `amazon/titan-embed-text-v2` | 0.02 | 1,024 [4] | 8,192 [4] | not stated in [4] | Amazon Bedrock | ✅ 1,024 dims |
| `mistralai/mistral-embed-2312` | 0.10 | 1,024 [4] | 8,192 [1] | not stated in [4] | Mistral (ZDR) | ✅ 1,024 dims |
| `cohere/embed-multilingual-v3.0` | 0.10 | 1,024 [4] | 512 [1] | "more than 100 languages" [4] | Amazon Bedrock eu-west-1 | ✅ 1,024 dims |
| `cohere/embed-v4` | 0.12 | not tested | 128k [1] | not stated in [4] | Amazon Bedrock eu-west-1 | – |
| `cohere/embed-5-fast` / `-pro` | 0.08 / 0.12 | not tested | 128k [1] | not stated in [4] | Cohere | – |
| `nvidia/nemotron-3.5-embed-1b` | 0.015 | not tested | 32k [1] | "multilingual retrieval" [4] | DeepInfra (fp16) | – |
| `google/gemini-embedding-001` | 0.15 | – | 20k [1] | "top spot on the Massive Text Embedding Benchmark" [4] | Google Vertex, **Safety Retention only** | ❌ refused |
| `google/gemini-embedding-2` | 0.20 | – | 8,192 [1] | – | Google Vertex, **Safety Retention only** | – |
| `mongodb/voyage-4`, `-4-lite`, `-4-large` | 0.06 / 0.02 / 0.12 | – | 32k [1] | "multilingual" [4] | **none** | ❌ refused |

**Not usable:** `google/gemini-embedding-2-preview` and `openai/text-embedding-ada-002` have no ZDR endpoint, and the two `nvidia/nemotron-3.5-embed-*:free` models are free models, which `docs/legal/openrouter.md` forbids for Source content. **English-only** (ZDR on DeepInfra, but no use for German Venue pages): `baai/bge-base-en-v1.5`, `baai/bge-large-en-v1.5`, `intfloat/e5-base-v2`, `intfloat/e5-large-v2`, `thenlper/gte-base`, `thenlper/gte-large`, the five `sentence-transformers/*` models and `cohere/embed-english-v3.0` [4]. **Code or images:** `mistralai/codestral-embed-2505`, `mongodb/voyage-code-4`, `mongodb/voyage-multimodal-3.5` and `amazon/titan-embed-image-v1`.

## Why bge-m3

- **Fits pgvector as it is.** pgvector indexes `vector` "up to 2,000 dimensions" and `halfvec` "up to 4,000 dimensions" [9]. At 1,024 dims, bge-m3 takes a plain `vector(1024)` column with an HNSW index. Qwen3-4B needs `halfvec(2560)`. Qwen3-8B's 4,096 dims exceed even `halfvec`, so it would have to be cut client-side: OpenRouter lists only `encoding_format` as a supported parameter for every embedding model, and has no `dimensions` parameter [1, 8].
- **No instruction prefixes.** bge-m3 embeds queries and documents the same way [5]. Qwen3 wants a one-sentence English task instruction on every query, and gains "1% to 5%" from it [6]. That is one more thing to get wrong in a hand-built pipeline.
- **Two ZDR providers with identical output.** The same two texts embedded via DeepInfra (fp32) and Parasail gave a cosine similarity of 0.999999 per text (test below). Routing can switch between them without making the stored vectors inconsistent, so there is no need to pin one provider.
- **Cheapest multilingual tier.** At $0.01/M, it costs the same as Qwen3-8B and multilingual-e5-large, and half as much as text-embedding-3-small. At Stagepoi's volume none of these prices matters (see [Cost](#cost)).
- **Long enough context.** 8,192 tokens covers any Concert text. multilingual-e5-large and Cohere multilingual v3 stop at 512 tokens, which is enough for title, Artists, Venue and Source Tags, but not if descriptions ever join (spec #92, user story 15).
- **The same model runs locally.** `bge-m3` is on Ollama (567M params, 1.2 GB) [10], so experiments can run offline on the same model. Quantisation may differ, so don't mix local and OpenRouter vectors in one index **[unverified: whether they match]**.
- **Quality is not proven for Stagepoi.** Its makers report top results in English and other languages [5], but nobody has measured it on Dresden Concert text. The retrieval evals (spec #92, user stories 12–13) decide whether to switch. Switching means a new model ID and a full re-embed, as the spec already plans.

## AI SDK interface

Checked with `ai@7.0.185` and `@openrouter/ai-sdk-provider@3.1.0`, the versions in `packages/pipeline`.

```ts
import { embedMany } from 'ai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';

export const EMBEDDING_MODEL_ID = 'baai/bge-m3';

const model = createOpenRouter({ apiKey }).textEmbeddingModel(EMBEDDING_MODEL_ID, {
  extraBody: { provider: { zdr: true } }, // not `provider: { zdr: true }`, see below
});
const { embeddings, usage, providerMetadata } = await embedMany({ model, values: texts });
// embeddings: number[][] (1,024 each); usage.tokens
// providerMetadata.openrouter.provider: who served it, e.g. "DeepInfra"
// providerMetadata.openrouter.usage.cost: USD
```

- **`zdr` goes through `extraBody`.** The chat model's settings type `provider.zdr`, but the embedding model's settings don't: `textEmbeddingModel(id, { provider: { zdr: true } })` fails typecheck with "'zdr' does not exist in type". The provider spreads `extraBody` into the request body after its own `provider` field, and I saw the body sent as `{"model":"baai/bge-m3","input":[…],"provider":{"zdr":true}}`. Don't set `provider` in both places: `extraBody` wins.
- **Cost comes from `providerMetadata`, not `withCost`.** `withCost` in `packages/pipeline/src/llm.ts` wraps language models only. `embed` and `embedMany` return OpenRouter's cost in `providerMetadata.openrouter.usage.cost`.
- **Batch size.** The provider sets `maxEmbeddingsPerCall` to undefined, so `embedMany` sends every value in one request. Upstream limits per request are not documented **[unverified]**, so chunk large batches.
- **Node's built-in fetch ignores `HTTPS_PROXY`** unless `NODE_USE_ENV_PROXY=1` is set. This only matters in cloud sessions, whose traffic goes through a proxy.

## Live test, 2026-12-16

A script in `packages/pipeline` called `embedMany` (three short German Concert texts) and `embed` (one German query) per model, with `provider: { zdr: true }`. The account has "ZDR only" set for every model group (`docs/legal/openrouter.md`).

| Model | Served by | Dims | Tokens (3 texts) | Cost (USD) |
|---|---|---|---|---|
| `baai/bge-m3` | Parasail, then DeepInfra on a later call | 1,024 | 49 | 0.00000049 |
| `qwen/qwen3-embedding-4b` | PrimeIntellect | 2,560 | 45 | 0.0000009 |
| `qwen/qwen3-embedding-8b` | Nebius | 4,096 | 45 | 0.00000045 |
| `openai/text-embedding-3-small` | Azure | 1,536 | 42 | 0.00000084 |
| `intfloat/multilingual-e5-large` | DeepInfra | 1,024 | 49 | 0.00000049 |
| `cohere/embed-multilingual-v3.0` | Amazon Bedrock | 1,024 | 43 | 0.0000043 |
| `amazon/titan-embed-text-v2` | Amazon Bedrock | 1,024 | 45 | 0.0000009 |
| `mistralai/mistral-embed-2312` | Mistral | 1,024 | 58 | 0.0000058 |
| `perplexity/pplx-embed-v1-0.6b` | Perplexity | 1,024 | 42 | 0.000000168 |
| `google/gemini-embedding-001` | refused: "No endpoints found matching your data policy (Zero data retention)" | | | |
| `mongodb/voyage-4-lite` | refused: same message | | | |

bge-m3 provider check: each provider was forced in turn with `provider: { zdr: true, only: [<provider>], allow_fallbacks: false }`. Cosine similarity between DeepInfra's and Parasail's vectors for the same text: 0.999999 for both texts.

Three texts say nothing about retrieval quality, so this test only checks that the calls work, the dims and the routing.

## Cost

[estimate] A Concert text (title, Artists, Venue, Source Tags) is about 15–60 tokens. In the test, three short ones came to 49 tokens. 1,000 upcoming Concerts × 50 tokens = 50k tokens, which costs **$0.0005 per full re-embed** at $0.01/M. The daily run re-embeds only new or changed Concerts, and search queries are a few tokens each. Even with a full re-embed every day, that is about $0.015/month. In practice it rounds to **€0**.

## Sources

1. OpenRouter embedding models API: https://openrouter.ai/api/v1/embeddings/models (queried 2026-12-16)
2. OpenRouter ZDR endpoint list: https://openrouter.ai/api/v1/endpoints/zdr (queried 2026-12-16)
3. OpenRouter, Zero Data Retention: https://openrouter.ai/docs/guides/features/zdr (read 2026-12-16)
4. OpenRouter model endpoints API, model descriptions: `https://openrouter.ai/api/v1/models/<model id>/endpoints` (queried 2026-12-16)
5. BGE-M3 README: https://github.com/FlagOpen/FlagEmbedding/tree/master/research/BGE_M3
6. Qwen3-Embedding README: https://github.com/QwenLM/Qwen3-Embedding
7. E5 README (multilingual models table): https://github.com/microsoft/unilm/tree/master/e5
8. OpenRouter embeddings API reference: https://openrouter.ai/docs/api/reference/embeddings (read 2026-12-16)
9. pgvector README: https://github.com/pgvector/pgvector
10. Ollama bge-m3: https://ollama.com/library/bge-m3 (via [ai-engineering-stack.md](ai-engineering-stack.md) [40], not re-read)
