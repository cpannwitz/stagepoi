## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (cpannwitz/stagepoi) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Parallel work

Before working on an issue (`/implement` or otherwise), read `docs/agents/parallel-work.md`: each issue gets its own worktree, its parent spec is checked before the PR, and the session ends back on `main`.

### Triage labels

Default five-role vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`. Every new or triaged ticket also gets `codeless` when it qualifies; parent specs get `spec` instead of a triage role (rules in the same file).

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Legal status of data

Stagepoi is non-commercial and stores only allowlisted data (`docs/adr/0005-data-allowlist-non-commercial.md`).

- Before touching a new platform, API or data source, read its file in `docs/legal/`, or create one from primary sources if none exists.
- Recheck any `docs/legal/` file whose "Last checked" date is older than 6 months before relying on it.
- Never store data the allowlist excludes. Every stored external fact carries its Source and licence class (open or non-commercial).
- When terms change, update the platform's file and the status table in `docs/legal/README.md`.
