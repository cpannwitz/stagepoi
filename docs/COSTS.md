# Expected costs

Running estimate of what Stagepoi costs. Update whenever a paid service is discussed or added. Figures marked _est._ are rough guesses, not checked prices.

| Item | When | Expected cost | Notes |
|---|---|---|---|
| Postgres (Docker, local) | now | €0 | |
| Node, pnpm, Kysely and other libraries | now | €0 | Open source |
| Langfuse Cloud, free tier | now | €0 | 50k units/month and 30 days of data; about 10× current needs |
| Hosted small LLMs | now | ~€0.15–1.30/month | ~10 LLM calls/day; ≤ ~€4/month if every Venue went through an LLM daily; batch APIs halve this |
| Hosted frontier model (drafting eval labels, hard cases) | now | _est._ €1–5/month, occasional | Depends on how often evals are rebuilt |
| Embeddings via OpenRouter (`baai/bge-m3`, $0.01/M tokens) | with semantic search (#92) | ~€0/month | [embedding-models.md](research/embedding-models.md): 1,000 Concerts × ~50 tokens ≈ $0.0005 per full re-embed; only new or changed Concerts are re-embedded |
| Cloudflare Email Routing + Email Worker + R2 | now | €0 | Receiving only; within the Workers Free and R2 free tiers. R2 needs a subscription with a payment method on file and has no spending cap, only budget alerts. Sending to arbitrary recipients would need Workers Paid ($5/month) |
| Domain stagepoi.com at Cloudflare Registrar | now | _est._ ~€10/year, at cost (check at checkout) | Renews at the registry's list price; DNS at Cloudflare |
| Always-on host | later | ~€7.13/month incl. VAT: Hetzner Cloud CPX02 in Helsinki (€6.53) + IPv4 (€0.50 excl. VAT) | Recommended ([hosting research](research/hosting.md)); a CX23 (4 GB) costs about the same once it can be ordered. Cheapest alternative: own Raspberry Pi 4, ~€1.50/month electricity + USB SSD €30–50 one-off. Decided in an ADR (#91) |

**Total now**: about €1–6/month, almost all of it LLM usage, plus the domain (about €10/year). Mail is free.
