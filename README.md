# Stagepoi

Find local live music, from the smallest pub gig to festivals. See [docs/VISION.md](docs/VISION.md) and [GLOSSARY.md](GLOSSARY.md).

## Setup

Needs Node 26+, pnpm and Docker.

```sh
pnpm install
cp .env.example .env
pnpm db:up        # Postgres in Docker
pnpm db:migrate
pnpm seed         # loads registry/venues.json
```

`pnpm typecheck` and `pnpm test` check the code.

Postgres runs the `pgvector/pgvector` image: `postgres:18` with the pgvector extension. A volume made with the plain `postgres:18` image keeps working: `pnpm db:up` recreates the container on the new image, and `pnpm db:migrate` enables the extension. Cloud sessions build the same pgvector version in `scripts/cloud-setup.sh`.

## The daily run

`pnpm run run` fetches every Source due today, imports the newsletters waiting in R2, extracts Listings, merges them into Concerts and deletes expired Fetches. Each Source is fetched at most once per calendar day (UTC). Running it again the same day fetches nothing new.

After each run it prints a summary:

```
Sources:  14 fetched (3 new, 10 unchanged, 1 failed, 0 blocked)
Listings: 42 created, 2 failed
Concerts: 5 new, 3 updated, 12 needing review in total
LLM cost: $0.00
```

Failed and blocked Sources follow as a table with their errors. A blocked Source has opted out and is retired (`docs/legal/tdm-text-and-data-mining.md`). The run exits with code 1 when any Source failed or was blocked. The other Sources still run.

A newsletter is imported only when its sender's footer was checked for a TDM reservation: once per sender, add its From address to the Source's `config.senders` in `registry/venues.json` and run `seed`. Until then, and while its `+tag` matches no Source, it stays in R2 and shows up as failed in each run. `pnpm --filter @stagepoi/pipeline cli newsletters` imports without extracting.

### Cron

Run it once a day from the repo, with Postgres up. Cron starts with a bare `PATH`, so set it to the folders of both `node` and `pnpm` (`dirname $(which node)` and `dirname $(which pnpm)`; with nvm or fnm they differ):

```cron
PATH=/opt/homebrew/bin:/usr/bin:/bin
0 6 * * * cd /path/to/stagepoi && pnpm run run >> "$HOME/stagepoi-run.log" 2>&1 || echo "stagepoi run failed: see ~/stagepoi-run.log"
```

Add it with `crontab -e`. The CLI reads `.env` from the repo root. Output goes to the log. The `|| echo` line runs on a non-zero exit, and cron mails its output when local mail is set up. A Mac must be awake at 06:00, or the run is skipped that day.

## Evals

The eval set measures extraction (per field), is-music classification and same-Concert matching, so readers and models can be compared. It runs by hand, never in CI, and needs `OPENROUTER_API_KEY` and the Langfuse keys.

1. `pnpm evals pin <source slug>...` pins each Source's newest Fetch into the eval set. Pick about 10 Venues of mixed formats, about 100 Listings in all, and at least one Venue with two Sources so there are same-Concert pairs. Pinned Fetches stay in Postgres: retention keeps them, retiring a Source deletes them.
2. `pnpm evals draft` has a frontier model draft labels for every pinned Fetch without any (`packages/evals/labels/fetches/<fetch id>.json`) and for each pair of Listings at one Venue on one date (`labels/pairs.json`). Drafts get `"reviewed": false`.
3. Correct the labels against the Source, set `"reviewed": true`, and commit them. Every Listing on the Fetch must be labelled, because extra Listings count against a reader. Labels hold only facts, never Source text (ADR 0005).
4. `pnpm evals run [--model <openrouter id>] [--llm]` scores a model, with each Source's own reader or, with `--llm`, the LLM extractor on every Fetch. It prints per-field accuracy, is-music accuracy, same-Concert accuracy and cost, and records the run as a Langfuse experiment (traces masked). Pairs are scored on their labelled facts, as dedupe would decide them (the identity rule, then the LLM judge), so extraction errors do not count twice; a judge's "unsure" counts as wrong.
5. `pnpm evals diff [source slug...] [--model <openrouter id>] [--llm]` shows *what* is wrong, which Langfuse can't (its traces are masked). For each labelled Fetch (of the given Sources, else all), it runs the reader as `run` does and prints each wrong field as `label → extracted`, then missed, extra and failed Listings. It pairs Listings with labels as `run` scores them. It prints facts only, never Source text, and stays out of Langfuse. Without `OPENROUTER_API_KEY` it skips the Sources whose reader is the LLM. It doesn't compare is-music.

The first baseline, why its scores are what they are, and how to read a run in Langfuse: [docs/research/eval-baseline-2026-12-03.md](docs/research/eval-baseline-2026-12-03.md).

`pnpm --filter @stagepoi/pipeline cli pinned` lists the pinned Fetches for their 6-monthly review.
