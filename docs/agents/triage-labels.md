# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## `codeless`

An extra label, applied alongside the triage role whenever an issue is created or triaged. It means the founder could implement, run or triage the issue from the Claude app or claude.ai/code (a cloud session with only the repo), without the founder's Mac.

Apply it unless the issue needs something that only lives on that Mac:

- secrets in the local `.env` (OpenRouter, Langfuse, R2 keys) or real calls that need them
- logged-in CLIs or dashboards (`wrangler deploy`, Cloudflare Email Routing, R2)
- gitignored local data (`evals/fixtures/`, real Fetches) or the founder's production database

Postgres-backed tests do not block the label: the cloud environment's setup script provides Postgres (#22). Specs and issues already done get no label.

## `spec`

A **spec** is a parent issue (problem, user stories, decisions) whose work lives in its sub-issues, the **tickets**. A spec carries `spec` plus a priority, and never a triage role or `codeless`, so a `ready-for-agent codeless` filter lists only tickets an agent can take. Every ticket is a sub-issue of its spec and carries a triage role, `codeless` when it qualifies, and a priority. Blocking edges between tickets are GitHub issue dependencies (`docs/agents/issue-tracker.md`).
