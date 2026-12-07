#!/usr/bin/env bash
# PreToolUse Bash: commands that are wrong in this repo for a mechanical reason.
source "$(dirname "$0")/lib.sh"
cmd=$(jq -r '.tool_input.command // empty')
[[ -n "$cmd" ]] || exit 0
# Only the first line, quoted text removed, so a commit message or heredoc
# that merely mentions a command does not trip a guard.
cmd=$(head -n 1 <<<"$cmd" | sed -E "s/'[^']*'//g; s/\"[^\"]*\"//g")

re_e2e_dashdash='test:e2e[[:space:]]+--([[:space:]]|$)'
[[ "$cmd" =~ $re_e2e_dashdash ]] && deny "pnpm forwards the literal '--' to Playwright, so -g becomes a file filter and the whole suite runs. Use: pnpm --dir apps/web exec playwright test <spec> -g \"<name>\" --reporter=line --workers=1"

re_root_dev='(^|[;&|[:space:]])(pnpm([[:space:]]+run)?|turbo)[[:space:]]+dev([[:space:]]|;|&|$)'
re_scoped='--filter|--dir|-C[[:space:]]|cd[[:space:]]+(apps|packages)/'
if [[ "$cmd" =~ $re_root_dev && ! "$cmd" =~ $re_scoped ]]; then
  deny "Root 'pnpm dev' starts the API and Telefun with the production .env. Playwright configs start only what a spec needs on loopback targets; run the spec instead."
fi

re_unit='test:(fast|core|full|affected|targeted|db-integration)|(^|[;&|[:space:]])(npx[[:space:]]+|pnpm[[:space:]]+(exec[[:space:]]+)?)?vitest([[:space:]]|$)'
[[ "$cmd" =~ $re_unit ]] && ask "Unit suites are legacy inventory: running one needs Fajar's approval for this change (E2E is the default regression check)."

re_discard='git[[:space:]]+(stash([[:space:]]|$)|reset[[:space:]]+--hard|clean[[:space:]]+-[a-zA-Z]*f|checkout[[:space:]]+--[[:space:]]+\.|restore[[:space:]]+\.)'
[[ "$cmd" =~ $re_discard ]] && ask "This can hide or discard dirty work that is not yours. To see the old behaviour, use 'git show HEAD:<path>' or a separate 'git worktree add' instead."

re_graph_extract='graphify[[:space:]]+extract'
[[ "$cmd" =~ $re_graph_extract ]] && ask "graphify extract calls a paid LLM backend; use 'graphify update .' unless Fajar asked for extract."
exit 0
