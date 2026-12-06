# AI model option order

## Requirement

Show available models from newest to oldest in KETIK, PDKT, Telefun, and the Monitoring model dialog. Keep saved selections, defaults, eligibility, and pricing rules intact.

## Design

Use one presentation order based on when each model became available in the app, with the existing relative order for models added together. Keep unfamiliar IDs visible at the end in the order received. Apply the order to each picker, including the filtered eligibility list in Monitoring.

## Tasklist

- [x] Confirm the existing pickers fail the chronological order assertions in focused browser tests.
- [x] Apply the shared ordering to the four pickers and document how to update it.
- [x] Verify the focused browser tests and repository checks.

## Verification

```sh
pnpm --dir apps/web exec playwright test ketik-flow-landing.spec.ts pdkt-flow-landing.spec.ts telefun-flow-landing.spec.ts monitoring-models.spec.ts -g 'Model terbaru tampil dulu' --reporter=line --workers=1
pnpm typecheck
pnpm lint
pnpm build
git diff --check
```

The baseline exited 1 with four order assertion failures. The first implementation run passed all order assertions and exposed two missing mocked Thinking Level reads in the Monitoring scenario. The fixture now covers both reads and the network audit still rejects unmocked requests. The initial lint run exited 1 because the order used model IDs in the frontend. The order now lives in the shared model registry.

On the final implementation, all five commands exited 0. Playwright passed all four browser scenarios. Lint reported existing warnings outside the changed files.

The quality review found no outstanding issue in the sort. Monitoring's existing `ModelTab` uses Boolean `loading` and `busy` flags for its request lifecycle.
