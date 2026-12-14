# DOMPurify patch for the Coolify release

## Requirement

Clear the production dependency audit for GHSA-qm7q-q8h9-jg8q so the current
Telefun changes can pass CI and enter the automatic Coolify deployment.

## Design

Lane D dependency security fix. The existing DOMPurify override controls the
jsPDF transitive dependency. Advance only that override to 3.4.18 and regenerate
the lockfile. Verify the advisory with the existing audit and exercise a normal
browser PDF export. The push uses the repository's existing CI and deploy
workflow.

## Tasklist

- [x] Confirm the failing production audit and identify the patched release.
- [x] Update the override and lockfile, and check the installed dependency path.
- [x] Verify the PDF export and local release gates before pushing.

## Local evidence

Before the change, `pnpm audit --prod` reported GHSA-qm7q-q8h9-jg8q.
After the change, `pnpm install --frozen-lockfile` and `pnpm audit --prod`
passed. `pnpm --filter @trainers/web why dompurify` resolved a single
DOMPurify 3.4.18 through jsPDF 4.2.1. The browser PDF export passed on both
versions.

```sh
E2E_APP_ORIGIN=http://localhost:3005 pnpm --dir apps/web exec playwright test ketik-review-pdf.spec.ts -g 'PDF sesi memuat telaah' --reporter=line --workers=1
```

`pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check` passed.
