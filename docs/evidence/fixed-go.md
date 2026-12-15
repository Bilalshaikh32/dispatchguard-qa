# DispatchGuard release decision

**GO (local synthetic scope only)**

- TypeScript check exit: `0`
- Playwright exit: `0`
- Executions: 21 expected, 0 unexpected, 0 flaky, 0 skipped.

## Passed risks by project

- **api-db**: DG-01, DG-02, DG-03, DG-04, DG-05, DG-06
- **desktop-chromium**: DG-07, DG-08, DG-09, DG-10
- **mobile-viewport**: DG-07, DG-08, DG-09, DG-10

## Exceptions

- No non-passing risk executions reported.

See the HTML report for server logs, SQL observations and failure traces. This gate covers a synthetic local workflow only; it is not a production readiness or security assessment.
