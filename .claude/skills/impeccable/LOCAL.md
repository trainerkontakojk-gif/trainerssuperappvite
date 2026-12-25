# Impeccable in this repo

- Source: https://github.com/pbakaus/impeccable, `.claude/skills/impeccable`, version 4.13.20, commit `dfc1d237aa85aace4f0a0b5d3dfd14a41626803a`. Apache 2.0 (`LICENSE`, `NOTICE.md`).
- Local changes: only the `trainers-superapp` block in `SKILL.md`, plus this file, `LICENSE`, and `NOTICE.md`.
- Left out on purpose: the design hook and the subagent files. The hook would run a downloaded program on every edit.
- `scripts/impeccable` downloads its engine (version pinned) from the project's GitHub releases into `~/.impeccable/` on first use and refuses it unless the SHA-256 matches `scripts/engine-checksums.txt`. Without the engine the skill still works from its text.
- To update: copy the folder from a newer release, read the diff, put the `trainers-superapp` block back, and update the version and commit above. Do not run `impeccable update` or `impeccable install`.
