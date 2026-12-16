# Where the daily pipeline runs: research notes

Researched 2026-12-16 for #112 (spec #91). Each claim cites the page that owns it. Facts read on the page itself carry its link. **[search snippet]** marks a fact taken from a web search summary of that vendor's own page, because this session could not open the page (its network blocked most vendor sites, see "Method" at the end). **[unverified]** marks anything with no primary source. **[est.]** marks my own estimates and **[interpretation]** my own reading. Recheck prices before buying anything: several moved during 2026.

> **Decision pending.** The founder decides in an ADR (spec #91, user story 4). This file recommends; it decides nothing.

## TL;DR

- **Recommendation: a Raspberry Pi 4 (4 GB) at home, with Postgres on a USB SSD instead of the SD card.** The repo runs on it unchanged: Node 26 and the pgvector image both ship arm64 builds, and every native package in the lockfile has a linux-arm64 build. Running cost is about €1.50/month of electricity [est.]. The only purchase is an SSD (about €30–50 [est.]).
- **Reuse the Cloudflare account around it, so the core setup needs no new provider.** Back up to R2 every night (a second EU bucket with a lifecycle rule). Use Cloudflare Tunnel with Access (free up to 50 users) to reach Postgres from the laptop, and later the MCP server. Healthchecks.io (free, EU) is the one recommended addition: it alerts when no run reports in, which also covers a dead Pi or a power cut. A small Worker on our own account can do the same.
- **Fallback: a small Hetzner VM**, if home power or network outages turn out to matter. The same Docker Compose and cron setup moves over unchanged. It costs about €5–9/month incl. VAT [search snippet, prices conflict], which would roughly double Stagepoi's monthly cost.
- **Not recommended: GitHub Actions with a managed Postgres (Neon or Supabase).** It conflicts with the spec, which says never to expose a Postgres port. In a public repo the run logs are public. Scheduled runs can be delayed or dropped, and are switched off after 60 days without repo activity. Raw Fetches would sit with two new processors.
- **Not recommended: Cloudflare alone.** Cloudflare has no Postgres. The Free plan's 10 ms CPU and 50 subrequests per cron can't hold a run. Paid Workers would mean rewriting the Node pipeline, and Containers are paid with only ephemeral disk. Both still need a database somewhere else.
- **Founder's hardware (unconfirmed):** three Pis. Per the planning session, one is a "regular Raspberry Pi 3, 4 GB RAM?", booting from an SD card with no external drive. A Pi 3 has at most 1 GB of RAM, so 4 GB means a Pi 4. Confirm on #112 with `cat /proc/device-tree/model` and `free -h`. Both cases are covered below.

## What Stagepoi needs from a host

Taken from the repo as of `cd0cc8a`:

- **One command, once a day:** `pnpm run run` (fetch → extract → dedupe → retention), started by cron (README "Cron"). It runs Sources one after another, with at least 5 s between requests to one host (`hostDelayMs = 5000`, `packages/pipeline/src/pipeline.ts`). It also skips any Source already fetched that UTC day, so a second cron later in the day is a free retry.
- **Run length:** 31 Sources today (`registry/venues.json`: 8 `html_llm`, 7 `html`, 5 `newsletter`, 4 `ical`, 3 `rss`, 2 `json_ld`, 2 `json_api`). One Source follows linked pages, up to `MAX_FOLLOWED_PAGES = 100`, at 5 s apiece. A run therefore takes from a few minutes up to about 10–15 minutes [est.]. Nearly all of it is waiting, not CPU.
- **Postgres 18 with pgvector** (`docker-compose.yml`: `pgvector/pgvector:1.0.0-pg18-trixie`), Node ≥ 26, pnpm 10.
- **Outbound only:** venue sites, OpenRouter, Langfuse Cloud (EU), and R2 for newsletters. Nothing calls in, except the founder's database UI for review and, later, the MCP server.
- **Secrets:** `.env` (OpenRouter, Langfuse and R2 keys, database URL). `.env` is gitignored.
- **Data rules:** raw Fetches are private TDM copies, deleted when no longer needed (`docs/legal/tdm-text-and-data-mining.md`). Wherever they are stored, that store is a processor of private copies. A backup counts too.

### Storage: 90 days of Fetches

A Fetch is stored only when the page changed (ETag/`If-Modified-Since` or the same content hash means "unchanged", `pipeline.ts`). Unpinned Fetches older than 90 days are deleted (`retention.ts`).

- **Upper bound [est.]:** suppose all 30 page-based Sources changed every day, at about 300 KB of HTML each. That is 30 × 300 KB × 90 ≈ 0.8 GB. The followed Source adds up to 100 pages × ~50 KB × 90 ≈ 0.45 GB if every page changed daily. That gives about 1.3 GB of raw text before compression.
- **Likely [est.]:** most calendars change a few times a week, not daily. Postgres also compresses large text values (TOAST), which typically shrinks HTML several times [interpretation]. A few hundred MB on disk, plus Listings, Concerts and embeddings.
- **Measure, don't guess:** on the laptop run `SELECT pg_size_pretty(pg_database_size('stagepoi'));` and `SELECT pg_size_pretty(pg_total_relation_size('fetch'));`, then extrapolate to 90 days.

Any SSD, and any VM disk of 20 GB or more, fits this many times over. It matters only for the managed-Postgres free tiers (Neon 1 GB per project, Supabase 500 MB quota, below).

## Comparison

"Pi" means the founder's Pi 4 4 GB plus a USB SSD. Costs include VAT where known.

| Criterion | Raspberry Pi at home | Small EU VM (Hetzner) | GitHub Actions cron + managed Postgres | Cloudflare (Workers cron, Containers, Hyperdrive) |
|---|---|---|---|---|
| **ARM64 / runtime** | Needs 64-bit Raspberry Pi OS. Node 26 ships linux-arm64 but no armv7l build [1]. The pgvector image is amd64 + arm64 [2], and so is the official `postgres` image [3]. The native packages in `pnpm-lock.yaml` (workerd, esbuild, rolldown, TypeScript 7, lightningcss, sharp) all have linux-arm64 builds. The pipeline's runtime dependencies are pure JS | x86 (CX) or arm64 (CAX), both fine | x86 Ubuntu runners, fine | Workers aren't Node: the Node CLI and `pg` would need porting, or a Container |
| **Postgres 18 + pgvector** | Same Docker Compose service as now | Same | Neon offers PG18 and pgvector 0.8.7 [4] **[search snippet]**. Supabase: version not confirmed [5] | Cloudflare hosts no Postgres. Hyperdrive only pools connections to an existing database [6] **[search snippet]** |
| **Storage (90 days of Fetches)** | SSD: plenty | CX23: 40 GB [7] **[search snippet]** | Neon Free: 1 GB per project [8], tight against the upper bound. Supabase Free: 500 MB billing quota, 2 GB disk; a paused project resumes only at ≤ 1 GB [9] **[search snippet]** | n/a (database elsewhere). Container disk is ephemeral [10] **[search snippet]** |
| **SD-card wear** | The risk, if Postgres stays on the SD card. Fix: USB SSD (Pi 4 boots from USB [11]) or NVMe on a Pi 5 via the $12 M.2 HAT+ [12] **[search snippet]** | n/a | n/a | n/a |
| **Backups to R2** | `pg_dump` + upload to an EU R2 bucket. Free within R2's 10 GB-month [13] | Same, or Hetzner Backups at +20% of the server price [14] **[search snippet]** | Neon/Supabase have their own; R2 dump from the Action also possible | Same as the database's host |
| **Remote access (review, later MCP)** | Cloudflare Tunnel (outbound-only, `cloudflared` has ARM64 builds [15]) with Access, free up to 50 users [16] **[search snippet]**. Or Tailscale (free Personal plan, 6 users [17] **[search snippet]**) | Same, or SSH | Managed Postgres is reached over the internet with a password. **This conflicts with spec #91** ("never an open Postgres port") | Tunnel as for the Pi |
| **Deploy flow** | `git pull` + `pnpm install --frozen-lockfile` + `pnpm db:migrate` before each run (the public repo needs no credentials), or by hand over the tunnel | Same | Built in: each run checks out `main` | `wrangler deploy` plus a container image build |
| **Secrets** | `.env` with mode 600 on the Pi | Same | GitHub Actions secrets | Worker secrets |
| **Run-failure alerts** | Healthchecks.io dead-man's switch (free, 20 checks, servers in Germany [18] **[search snippet]**), or a Worker cron on our own account that checks a heartbeat object in R2 and mails a verified address (free) | Same | Failed-run emails from GitHub. A run that never fires sends nothing | Worker logs; alerts are extra |
| **Monthly cost** | ~€1.40 electricity [est.: ~5 W × 730 h × 37.3 ct/kWh [19]] + SSD €30–50 once [est.] | ~€5–9 incl. VAT [7][14] **[search snippet, prices conflict]** | €0 (public repo, standard runners [20]) + €0 Neon Free | Workers Paid $5/month for Containers or long crons [10][21] + a database |
| **Power / network outages** | A missed day when power or the line is down. A second cron later in the day retries for free. Docker's `restart: unless-stopped` brings Postgres back after a power cut | Data-centre uptime | GitHub's: "some queued jobs may be dropped" under heavy load [22] **[search snippet]** | Cloudflare's |
| **Politeness (IP, User-Agent, delay)** | One stable residential German IP. The same polite client, unchanged | One data-centre IP of our own | **Shared Azure IP ranges** [23] **[search snippet]**, as used by many other bots. Venue sites or their CDNs may block them, and we can't name a stable IP if a venue asks [interpretation] | Cloudflare egress IPs, shared [unverified] |
| **New providers** | none (Cloudflare Tunnel/Access: extend `cloudflare.md`); Healthchecks.io if chosen | Hetzner | GitHub Actions (beyond the repo), Neon or Supabase | none (extend `cloudflare.md`) |

## Option notes

### Raspberry Pi at home (recommended)

**Which Pi.** The Pi 4 4 GB that the founder probably has is enough: Postgres with default settings, the Node run (a few hundred MB [est.]) and Docker fit in 4 GB with room to spare [interpretation]. Don't buy a Pi 5 for this. Prices rose in several rounds in 2026 because of memory costs: news reports put the Pi 5 4 GB at $110 and the 8 GB at $180 after October 2026 [24][25] **[news, not the official price page]**. A Pi 5 is worth it only if no Pi 4 is free: it boots from NVMe through the M.2 HAT+ ($12) [12].

**If it is really a Pi 3.** It has 1 GB of RAM. The current 64-bit Raspberry Pi OS (Trixie) supports the Pi 3 [26] **[search snippet]**, so Node 26 and the arm64 images run. But Postgres, Docker and a Node run with LLM calls in 1 GB would lean on swap, and swap on an SD card is exactly the wear to avoid. Try it only with Postgres tuned down (`shared_buffers=64MB`) and swap on the SSD. Otherwise use a Pi 4, or the VM fallback.

**Storage.** Put Postgres's Docker volume (or the whole OS) on a USB 3 SSD. The Pi 4 bootloader tries SD, then NVMe, then USB, and `raspi-config` can put USB first [11] **[search snippet]**. Older Pi 4s may ship with an SD-only boot order and need a bootloader update [11]. SD cards wear out under small random writes and corrupt on power loss. Postgres writes WAL and checkpoints even on a quiet day [interpretation; no primary endurance figures found]. An SSD removes most of that risk for €30–50 [est.]. Keep the SD card only for booting if USB boot won't work.

**Setup sketch** (for the follow-up tickets, not decided here):
- Raspberry Pi OS Lite 64-bit, Docker, Node 26 (the official arm64 tarball, as `scripts/cloud-setup.sh` installs it), pnpm 10.
- Postgres from the existing `docker-compose.yml`, but publish the port on `127.0.0.1:5432` only, and add `restart: unless-stopped`.
- Cron at e.g. 06:17 and 18:17 (the second run fetches only Sources the first one missed): `git pull --ff-only && pnpm install --frozen-lockfile && pnpm db:migrate && pnpm run run`, then ping the alert URL with the exit code.
- Nightly `pg_dump -Fc` uploaded to a second R2 bucket (EU jurisdiction, never public, its own token, a lifecycle rule). R2 accepts standard S3 tools [13], and the pipeline already signs R2 requests with `aws4fetch`.
- Cloudflare Tunnel on the Pi, outbound only. The laptop reaches Postgres through `cloudflared access tcp` or the WARP client, behind an Access policy for the founder's account [16] **[search snippet]**. No port is opened on the home router.

**Moving the database** (story 6): `pg_dump -Fc` on the laptop, then `pg_restore` on the Pi. It keeps the pinned eval Fetches. Both run Postgres 18 with the same pgvector image.

### Small EU VM (fallback)

Hetzner Cloud, Germany or Finland. The CX23 (2 vCPU, 4 GB, 40 GB, 20 TB traffic) is listed both "from €2.99" and "€5.99 per month, excl. VAT" on different Hetzner pages [7] **[search snippet]**. Hetzner raised prices on 1 April 2026 (all customers) and again on 15 June 2026 (new orders) [27] **[search snippet]**, so check the live page. Add a primary IPv4 (€0.50/month on an older docs page [28] **[search snippet]**) and optional backups (+20%) [14]. That is roughly €5–9/month incl. VAT [est.].

It runs the same Compose file and cron, with the same R2 backups and Tunnel, and no power or SD-card worries. Against it: monthly cost about equal to all of Stagepoi's other spend (`docs/COSTS.md`), a new processor for the raw Fetches, and a data-centre IP. Hetzner needs a `docs/legal/` file, including its DPA (AVV) [unverified]. Netcup was not checked: its site was blocked from this session.

### GitHub Actions cron + managed Postgres (not recommended)

- **Free:** standard runners are free for public repos. Jobs may run up to 6 hours [20] **[search snippet]**.
- **Unreliable schedule:** runs can be delayed at busy times, and "some queued jobs may be dropped". GitHub suggests avoiding minute 0. In a public repo, scheduled workflows are "automatically disabled when no repository activity has occurred in 60 days" [22] **[search snippet]**.
- **Public logs:** a public repo's Action logs are public. One careless log line with Source text, or a secret printed by mistake, would be published. That breaks ADR 0005 and `docs/legal/github.md` [interpretation].
- **Shared runner IPs:** Ubuntu runners use Azure data-centre ranges, and GitHub itself advises against relying on them [23] **[search snippet]**. They are likelier to be rate-limited or blocked by venue CDNs, and we can't give a venue a stable address [interpretation].
- **Neon Free:** 1 GB per project, 100 CU-hours a month, scale to zero after 5 minutes, Frankfurt region, PG18, pgvector [4][8] **[search snippet]**. **Supabase Free:** 500 MB quota, paused after a week of low activity, 2 active projects, Frankfurt [5][9] **[search snippet]**. Either one is a new US-based processor for raw Fetches, and both are reached over the public internet. That conflicts with the spec's "never an open Postgres port" decision.

### Cloudflare (not recommended as the host; recommended as the glue)

- **Workers Free:** 10 ms CPU and 50 subrequests per invocation, 5 Cron Triggers per account [21]. A run makes far more than 50 requests (31 Sources, opt-out files, up to 100 followed pages, LLM calls), so the Free plan can't hold it.
- **Workers Paid ($5/month):** 5 minutes of CPU and 15 minutes of wall time per Cron Trigger [21]. A run's 5 s host delays are wall time, so a run could hit the 15-minute limit as Sources grow. The pipeline would have to move from Node, `pg` and `node:timers` to Workers and Workflows. That is an ADR-sized rewrite, which the spec doesn't ask for ("the existing Docker Compose setup and the single `run` command are the starting point").
- **Containers:** Workers Paid only. Disk is "ephemeral by default", so a sleeping instance restarts from its image [10] **[search snippet]**. A cron could start the existing CLI in a container, but Postgres would still have to live elsewhere.
- **Hyperdrive:** a connection pool in front of an existing Postgres (Free: 100,000 queries a day, ~20 connections) [6] **[search snippet]**. It is useful only if a Worker (e.g. a later MCP server) needs the database.
- **What to use:** R2 for backups, Tunnel with Access for remote access, and optionally a Worker cron as the run-failure alarm. All are on the existing account and within free tiers.

## Recommendation

1. **Host:** the founder's Pi 4 (4 GB), 64-bit Raspberry Pi OS, Postgres on a USB SSD. Confirm the model and RAM first. If it is a Pi 3, or no SSD is wanted, use the Hetzner fallback.
2. **Schedule:** cron twice a day. The second run retries only what the first one missed, which covers a short outage.
3. **Deploy:** pull `main`, install and migrate before each run, so a merge reaches the Pi by the next run (stories 8, 9).
4. **Backups:** nightly `pg_dump` to a second EU R2 bucket, kept 14 days by a lifecycle rule (see the open doubt on retention below). Test a restore into a scratch database (stories 11, 12).
5. **Access:** Cloudflare Tunnel with Access for the database UI now and the MCP server later. Tailscale is the simpler alternative if Access for TCP proves awkward (stories 13, 15).
6. **Alerts:** Healthchecks.io, pinged at the end of each run with its exit code, plus email when a ping is missing. To avoid a new provider: a Worker cron that checks a heartbeat object in R2 (story 10).
7. **Cost:** about €1.50/month plus an SSD once. Total spend stays at about €1–6/month (story 16).

## New providers (docs/legal)

None of these may be used until it has a `docs/legal/` file. Each is now listed in `docs/legal/README.md` under "Not covered":

| Provider | Needed for | What the file must answer |
|---|---|---|
| Cloudflare Tunnel / Access (Zero Trust) | remote access (recommended) | Extend `cloudflare.md`: whether Zero Trust has its own terms beyond the Self-Serve Agreement, and what it logs |
| Healthchecks.io | run alerts (recommended) | DPA, what a ping body may contain (only the exit code and a run summary, never Source text) |
| Tailscale | remote access (alternative) | DPA; the Personal plan is "only suitable for non-commercial use" [17] **[search snippet]** |
| Hetzner | VM fallback | DPA (AVV), location, processor role for raw Fetches |
| Neon, Supabase | not recommended | only if chosen |
| GitHub Actions | not recommended | `github.md` covers the repo only; Actions logs are public |

## Open doubts

- **Pi model, RAM and storage:** unconfirmed (see TL;DR). Asked on #112.
- **Backup retention vs. Fetch retention:** a backup keeps Fetches that retention has since deleted. A 14-day backup window keeps an unpinned Fetch at most 90 + 14 days. Whether that fits "deleted when no longer needed" (§44b) belongs in the ADR [interpretation].
- **Real database size:** measure it on the laptop before choosing the SSD size or the backup window (queries above).
- **Pi power draw:** no official idle figure was read. The ~5 W is an estimate.
- **Hetzner's current CX23/CAX11 prices:** the search snippets conflict (€2.99 vs. €5.99 excl. VAT). Check the live page.
- **Cloudflare Access for TCP:** the exact Postgres setup (`cloudflared access tcp` vs. the WARP client) was not read on the page itself.

## Method

This session's network allowlist blocked most vendor sites at first. After the hosts were allowed, the Cloudflare Workers limits page [21] was read on the page itself. A batch fetch of the other pages was then refused by the session's permission check, so the remaining vendor facts come from web search summaries of each vendor's own domain (marked **[search snippet]**). The architecture facts were checked directly against Node's release index [1], the Docker registry manifest of the pgvector image [2] and Docker Hub [3]. A follow-up session with page access should replace the snippets with page reads before the ADR.

## Sources

1. Node.js 26 release index, `SHASUMS256.txt`: https://nodejs.org/dist/latest-v26.x/SHASUMS256.txt (read 2026-12-16; v26.15.0 has `linux-arm64` and `linux-x64`, no `linux-armv7l`)
2. Docker registry manifest of `pgvector/pgvector:1.0.0-pg18-trixie` (read 2026-12-16 via `registry-1.docker.io`: platforms `amd64`, `arm64`)
3. Docker Hub, official `postgres` image, "Supported architectures" (includes `arm64v8`; tags `18`, `18.7-trixie`): https://hub.docker.com/_/postgres
4. Neon, Postgres extensions (pgvector 0.8.7 for PG14–18): https://neon.com/docs/extensions/pg-extensions; regions: https://neon.com/docs/introduction/regions
5. Supabase, available regions (Frankfurt `eu-central-1`): https://supabase.com/docs/guides/platform/regions
6. Cloudflare Hyperdrive pricing and limits: https://developers.cloudflare.com/hyperdrive/platform/pricing/, https://developers.cloudflare.com/hyperdrive/platform/limits/
7. Hetzner Cloud, cost-optimized plans (CX23): https://www.hetzner.com/cloud/cost-optimized/
8. Neon plans (Free: 100 projects, 100 CU-hours and 1 GB per project, scale to zero after 5 min): https://neon.com/docs/introduction/plans
9. Supabase, free project pausing: https://supabase.com/kb/faqs/platform/free-project-pausing; database size: https://supabase.com/docs/guides/platform/database-size; pricing: https://supabase.com/pricing
10. Cloudflare Containers pricing and FAQ: https://developers.cloudflare.com/containers/platform/pricing/, https://developers.cloudflare.com/containers/faq/
11. Raspberry Pi documentation, configuration (boot order): https://www.raspberrypi.com/documentation/computers/configuration.html
12. Raspberry Pi M.2 HAT+ ($12, NVMe boot on Pi 5): https://www.raspberrypi.com/products/m2-hat-plus/, https://www.raspberrypi.com/news/m-2-hat-on-sale-now-for-12/
13. Cloudflare R2 pricing (free tier 10 GB-month, as recorded in `docs/legal/cloudflare.md`): https://developers.cloudflare.com/r2/pricing/; rclone with R2: https://developers.cloudflare.com/r2/examples/rclone/
14. Hetzner Cloud billing FAQ (backups 20% of the server price): https://docs.hetzner.com/cloud/billing/faq/
15. Cloudflare Tunnel downloads (Linux ARM64 binary, .deb, .rpm): https://developers.cloudflare.com/tunnel/downloads/
16. Cloudflare Zero Trust plans (free up to 50 users): https://www.cloudflare.com/plans/zero-trust-services/; account limits: https://developers.cloudflare.com/cloudflare-one/account-limits/; private hostnames: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/private-net/cloudflared/connect-private-hostname/
17. Tailscale pricing (Personal: 6 users, unlimited user devices, non-commercial use): https://tailscale.com/pricing; https://tailscale.com/docs/account/manage-plans/free-plans-discounts
18. Healthchecks.io pricing (Hobbyist: $0, 20 checks): https://healthchecks.io/pricing/; about (Hetzner bare metal, Germany): https://healthchecks.io/about/
19. BDEW-Strompreisanalyse Oktober 2026 (households, 3,500 kWh/year: 37.3 ct/kWh): https://www.bdew.de/service/daten-und-grafiken/bdew-strompreisanalyse/
20. GitHub Actions billing and limits (free for public repos on standard runners; 6-hour job limit): https://docs.github.com/en/billing/concepts/product-billing/github-actions, https://docs.github.com/en/actions/reference/limits
21. Cloudflare Workers limits (read on the page 2026-12-16: Free 10 ms CPU, 50 subrequests, 5 Cron Triggers; Paid 5 min CPU, 10,000 subrequests; Cron Triggers 15 min wall time): https://developers.cloudflare.com/workers/platform/limits/
22. GitHub Docs, events that trigger workflows, `schedule`: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows; disabling a workflow: https://docs.github.com/en/actions/using-workflows/disabling-and-enabling-a-workflow
23. GitHub-hosted runners reference, IP addresses: https://docs.github.com/en/actions/reference/runners/github-hosted-runners
24. Raspberry Pi, "More memory-driven price rises" (2026-02-02): https://www.raspberrypi.com/news/more-memory-driven-price-rises/
25. Phoronix, "Raspberry Pi 5 2GB Price Increases To $77.50 USD" (Oct 2026; also lists 4 GB $110, 8 GB $180): https://www.phoronix.com/news/Raspberry-Pi-5-2GB-Price-77.50
26. Raspberry Pi OS downloads (64-bit, Trixie; compatible with Pi 3B+ and later): https://www.raspberrypi.com/software/operating-systems/
27. Hetzner, price adjustments of 1 April 2026 and 15 June 2026: https://www.hetzner.com/pressroom/statement-price-adjustment/, https://www.hetzner.com/pressroom/standardization-and-price-adjustment-of-our-server-products/
28. Hetzner, IP pricing: https://docs.hetzner.com/general/infrastructure-and-availability/ipv4-pricing/
