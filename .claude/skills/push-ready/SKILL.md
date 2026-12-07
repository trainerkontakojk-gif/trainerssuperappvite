---
name: push-ready
description: Pre-push gate for Trainers SuperApp — run the lane's checks in order, collect exact evidence, then commit and push to main. Use before every commit/push of finished work.
---

# Push-ready

1. `git status --short`: commit only owned paths; unrelated changes go in separate commits.
2. Run the lane's gates (`docs/AGENT_WORKFLOW.md` §1); for runtime changes run `verify` first.
3. Commit (the hooks check the changelog entry, trailer, and repo rules), `git push origin main`, then check CI once with `gh run list --limit 3`.
4. Report each command with its result, anything skipped and why, the pushed commits, and the CI state.
