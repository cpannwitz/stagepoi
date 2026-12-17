# Hetzner (Cloud server for the daily pipeline)

- **Status:** `usable: processor` (EU location only, after the DPA is concluded in the customer account)
- **Last checked:** 2026-12-17 · **Recheck by:** 2027-06-17 (+6 months)

## What we use it for
- Planned: one Hetzner Cloud server (CPX02, an EU location) that runs the daily `run` and the Postgres database, including the private raw Fetches and the pinned eval Fetches ([hosting research](../research/hosting.md), spec #91). The founder decides this in the ADR (#113).
- Not used: Hetzner Backups, snapshots, Object Storage, the AI Inference API. Backups go to R2 ([cloudflare.md](cloudflare.md)).

Hetzner is the processor, and Stagepoi is the controller of the database's contents.

## Contract
- **Hetzner Online GmbH**, Industriestr. 25, 91710 Gunzenhausen, Germany; Ansbach Registration Office, HRB 6089 ([legal notice](https://www.hetzner.com/legal/legal-notice/)).
- **Terms and Conditions**, version 2.0.1, last updated 17 November 2026 ([terms](https://www.hetzner.com/legal/terms-and-conditions/)). They include:
  - German law. The place of jurisdiction is Gunzenhausen (§14).
  - Contracts run for an unlimited time. Either party may terminate "with 30 days' notice to the end of the month" (§2.5, §2.6).
  - "Special terms" for US customers, which don't apply to us.
- **Cloud and vServer Service Agreement**, the product terms for Cloud servers ([cloud terms](https://www.hetzner.com/legal/cloud-server/)):
  - An SLA of "commercially reasonable efforts" for 99.9% monthly availability. Compensation is Cloud Credits only, at most 100% of the monthly invoice.
  - The SLA excludes snapshots and backups.
- **DPA (Art. 28 GDPR) is not automatic**: "This contract for processing orders is not concluded automatically" (Terms §6.2). It is concluded in the customer account by ticking "I agree to the agreement"; no signature is needed. Annex 1 asks for the types of personal data and the categories of data subjects. Hetzner does not sign individual DPAs or change its DPA ([data privacy FAQ](https://docs.hetzner.com/general/general-terms-and-conditions/data-privacy-faq/)). Without a DPA, Hetzner "assume[s] that the Customer is not processing third party personal data" (Terms §6.3).
- **Liability**: limited to "the foreseeable damage typical for this type of contract, up to a maximum of 100 % of the price for the Customer's monthly product rental" for ordinary negligence; no liability for lost profit (Terms §9.1).

## Allowed
- Running our own software on a Cloud server with full root rights; "The Customer is responsible for managing and securing these products at their own expense and risk" (Terms §5.1).
- Processing personal data, including special categories, under the DPA. Hetzner's technical and organisational measures apply to all data (DPA FAQ).
- **Data stays in the EU at an EU location**: "If you choose a product location within the EU, your server data and related data are stored and processed exclusively within the EU. This also includes our support services." The EU Cloud locations are Falkenstein, Nuremberg and Helsinki (DPA FAQ).
- Hetzner says it generally has no access to the data on a server (DPA FAQ).

## Forbidden / restricted
- **Prohibited actions on Cloud servers** (cloud terms §2):
  - crypto mining
  - "The scanning of foreign networks or foreign IP addresses"
  - fake source IPs

  Our crawler requests known Venue pages politely (User-Agent, opt-out files, per-host delay). It scans no networks or address ranges [interpretation].
- **Integrity of third parties' systems**: no (d)DoS, no open mail relays. Violations allow locking without notice (Terms §5.2). Abusive and illegal actions are banned (Terms §5.4).
- **Content and law**: the customer must comply with intellectual property, competition and data protection law on its own, and indemnifies Hetzner (Terms §8.1). We publish nothing from the server (Terms §8.2). Spam is banned (Terms §8.3).
- **Locking**: Hetzner may lock the account without notice for content that harms its infrastructure, or for a breach of §8.1–8.3 (Terms §2.7, §8.4). An abuse report from a Venue would go through Hetzner's [abuse form](https://www.hetzner.com/legal/system-policies/). How quickly we must answer one is **[unverified]**.
- **Backups are our job**: "The Customer is responsible for making regular backups … the backups should be stored outside the server provided by us" (Terms §5.5). Hence the nightly dump to R2.
- **Only EU locations.** Cloud servers also exist in the USA and Singapore (DPA FAQ). Never put Stagepoi data there.

## What we may store
- n/a as a data source. As a processor, the server holds the whole database: the facts, and the raw Fetches as private TDM copies under §44b ([tdm-text-and-data-mining.md](tdm-text-and-data-mining.md), ADR 0005). Retention rules are unchanged: unpinned Fetches are deleted after 90 days.
- **Before the first Fetch reaches the server**, conclude the DPA and fill in Annex 1 [recommendation]:
  - Data types: contact and identity data that appear in public Venue pages and Venue newsletters (names of artists, organisers and venue staff, and email addresses in newsletter headers).
  - Data subjects: artists, venue staff, newsletter senders, the founder.
- Pick an EU location (Helsinki or Falkenstein/Nuremberg). It decides where the data lives.

## Attribution / display
- n/a

## Open doubts / unverified
- **Sub-processors**: listed in a PDF linked from the DPA FAQ, which was not read.
- **The DPA text itself** (German and English templates linked from the FAQ) was not read. Only the FAQ's description of it was.
- **Abuse handling**: no deadline or process was read.
- **AI training**: nothing read suggests Hetzner uses server contents. The FAQ says Hetzner generally has no access to them [interpretation]. The separate AI Terms cover only Hetzner's Inference API, which we don't use.
- **Orderability**: on 2026-12-16 the founder reported that the CPX02 can be ordered and the CX23 cannot.

## Evidence
- [hosting.md](../research/hosting.md) (Hetzner sections).
- Primary sources linked inline above, read 2026-12-17.
