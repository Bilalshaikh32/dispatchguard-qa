# DispatchGuard release decision

**NO-GO**

- TypeScript check exit: `0`
- Playwright exit: `1`
- Executions: 16 expected, 5 unexpected, 0 flaky, 0 skipped.

## Passed risks by project

- **api-db**: DG-01, DG-02, DG-03, DG-05
- **desktop-chromium**: DG-07, DG-09, DG-10
- **mobile-viewport**: DG-07, DG-09, DG-10

## Exceptions

- Missing: {'api-db': ['DG-04', 'DG-06'], 'desktop-chromium': ['DG-08'], 'mobile-viewport': ['DG-08']}
- api-db: failed: DG-04 · cancel from RESERVED restores inventory exactly once
- api-db: failed: DG-04 · cancel from PACKED restores inventory exactly once
- api-db: failed: DG-06 · simultaneous pack and cancel yield a valid serial audit trail
- desktop-chromium: failed: DG-08 · cancelling returns stock in the same browser view
- mobile-viewport: failed: DG-08 · cancelling returns stock in the same browser view

See the HTML report for server logs, SQL observations and failure traces. This gate covers a synthetic local workflow only; it is not a production readiness or security assessment.
