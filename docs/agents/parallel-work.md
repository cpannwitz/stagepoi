# Parallel work

Several Claude sessions run at once, each started in the main checkout and each on its own issue. Every session works in its own **worktree**, so it only ever sees its own changes.

Commits, branches, worktrees, PRs and issue comments you don't remember belong to another session. Touch only your own worktree, branch, issue and PR.

The main checkout stays on `main` at all times: no edits, no commits, no other branch checked out there.

## Steps for one issue

1. **Claim.** `gh issue view <n> --json title,assignees,state`. If the issue already has an assignee, another session owns it: stop and tell the user. Otherwise run `gh issue edit <n> --add-assignee @me` and state the title. Claim before you change anything else. Then read the issue's parent **spec** (`gh api repos/{owner}/{repo}/issues/<n> --jq .parent_issue_url`), if it has one: its decisions bind your work.
2. **Enter a worktree.** Run `git fetch origin main`, then call `EnterWorktree` with name `issue-<n>`. It creates `.claude/worktrees/issue-<n>/` on a new branch from `origin/main`. Done when `git status` shows a clean tree in that directory.
3. **Install.** `pnpm install --frozen-lockfile --prefer-offline`. This takes seconds (pnpm hard-links from its store) and creates the worktree's own workspace links, so `@stagepoi/*` imports resolve to this worktree's code.
4. **Work** inside the worktree only. Tests automatically use a database of their own (`stagepoi_test_issue_<n>`, created on first run), so parallel test runs don't interfere.
5. **Finish.** `pnpm typecheck` and `pnpm test` pass. Rebase onto `origin/main`, push the branch, open a PR whose body contains `Closes #<n>`.
   **Spec check**, when the issue has a parent spec: every acceptance criterion of the issue is met, and the work follows the spec's decisions. If this is the spec's last open sub-issue, audit every user story of the spec against `main` plus this PR. Each uncovered story becomes a new sub-issue of the spec (labelled per `docs/agents/triage-labels.md`). When every story is covered, add `Closes #<spec>` to the PR body. Done when the PR body lists the result: "spec #<s>: N open sub-issues left", or "all user stories covered", or the new sub-issues.
6. **Return to `main`.** Call `ExitWorktree` with `action: "remove"`. The branch lives on in the PR. Done when `git branch --show-current` in the session's directory prints `main`.

To follow up on an open PR (review fixes, CI failures), repeat steps 2–6 with `gh pr checkout <pr>` after entering the worktree, then push to the same branch.

## Shared state between worktrees

- **Stash.** All worktrees share one stash stack, so another session may pop your entry. Set work aside with a WIP commit on your branch instead.
- **Postgres.** One container serves every worktree. Run `pnpm db:up` and `docker compose` from the main checkout: Compose names the project after the directory, so from a worktree it starts a second stack that collides on port 5432. Cloud sessions (claude.ai/code) have no such container: `scripts/cloud-setup.sh` starts a local Postgres with the same role and databases at session start.

## Conflicts that worktrees don't prevent

- **Migrations.** `packages/db/src/index.ts` registers migrations by number. Two branches both adding `0005_*` conflict there. When you rebase in step 5 and `main` already has your number, renumber yours to the next free one, in both the file name and `index.ts`.
- **Overlapping issues.** Before claiming, look for open PRs from other sessions (`gh pr list`) that touch the same package or files as your issue. If one does, tell the user and suggest running the two issues one after the other.
