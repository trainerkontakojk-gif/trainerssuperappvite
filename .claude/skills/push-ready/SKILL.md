---
name: push-ready
description: Pre-push gate for Trainers SuperApp — run the lane's checks in order, collect exact evidence, then commit, push a work branch, and open a PR for Fajar to merge. Use before every commit/push of finished work.
---

# Push-ready

1. `git status --short`: commit only owned paths; unrelated changes go in separate commits. Work on a branch, never on `main`.
2. Run the lane's gates (`docs/AGENT_WORKFLOW.md` §1); for runtime changes run `verify` first.
3. Commit (the hooks check the changelog entry, trailer, and repo rules), then `git push -u origin <branch>`. Never push to `main`: a push or merge to `main` deploys production through Coolify.
4. Open a PR that fills in `.github/pull_request_template.md`, then check its CI once. Fajar merges; do not merge it yourself.
5. Report each command with its result, anything skipped and why, the PR link, and the CI state.
