#!/usr/bin/env bash
# PostToolUse Edit|Write: flag edits to the checks that judge a change.
source "$(dirname "$0")/lib.sh"
f=$(jq -r '.tool_response.filePath // .tool_input.file_path // empty')
[[ -n "$f" ]] || exit 0
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
rel="${f#"$root"/}"
case "$rel" in
  turbo.json) note "Before changing turbo.json, check node_modules/turbo/docs/: it matches the installed Turbo version." ;;
  apps/web/playwright*.config.ts | eslint.config.mjs | */tsconfig*.json | tsconfig*.json | \
    .githooks/* | .github/workflows/* | scripts/check-*.mjs | .claude/hooks/* | \
    scripts/test-core.json | scripts/test-fast.json) ;;
  apps/*/e2e/*.spec.ts)
    git -C "$root" cat-file -e "HEAD:$rel" 2>/dev/null || exit 0 ;;
  *) exit 0 ;;
esac
note "You changed a check that judges changes ($rel). That is allowed only when changing this check is the task; say so in the commit. Never loosen, skip, or retry a check to make your own change pass."
