# Release test strategy

## Business rules

One SKU starts with 8 units. Accept a reservation only when the requested integer quantity is within the product rule and sufficient stock remains. Reserve deducts stock immediately. Pack moves the item to staging without changing stock. Dispatch consumes the held allocation; it must not deduct stock twice. Cancellation from reserved or packed returns the original quantity exactly once. Both terminal states reject further transitions. Every accepted state change writes an ordered event.

Accounting oracle: **capacity = available + held + dispatched**. Held is the sum of reservations and packed orders. Dispatched units are counted as consumed; cancelled orders are not allocations. The test query works from original persisted rows, not from the application's response. Event assertions also check the legal transition order when required; a balance alone cannot prove an order was shipped correctly.

## Traceability

| ID | Priority | Failure that matters | Evidence / expected decision |
|---|---|---|---|
| DG-01 | Critical | Dispatch deducts twice or skips audit states | 201/200, DTO and exact event sequence, independent SQL through reserve/pack/dispatch; terminal cancel is 409. |
| DG-02 | High | Invalid quantities enter inventory | Seven explicit bad types/boundaries return 422 and persist no order/event. |
| DG-03 | Critical | Two competing orders both consume the last stock | Concurrent final-unit requests produce one 201 and one 409, available 0, held 8, no extra event; repeat runs are not a load test. |
| DG-04 | Critical | Cancel visually succeeds but stock disappears, or a replay adds units twice | Cancel from RESERVED and PACKED yields 200, then repeat HTTP 409; stock 8, discrepancy 0, no extra event. |
| DG-05 | High | Skipped states or malformed input modify persisted data | 409 skipped, 404 unknown, 422 bad target, 400 malformed JSON; unchanged ledger and event count. |
| DG-06 | Critical | Pack and cancel interleave into a corrupted history | Either legal serial order accepted: pack first then cancel, or cancel first then pack rejected. Final stock 8. |
| DG-07 | High | Common keyboard or reload flow breaks | Real reserve via keyboard, pack, dispatch, terminal controls removed, persisted after reload, SQL and screenshot. |
| DG-08 | Critical | Cancelled operator view and inventory disagree | Browser reproduces on desktop and narrow Chromium; SQL validates successful fix. |
| DG-09 | High | A stale tab silently cancels a dispatched order | Conflict message, refreshed terminal state, no extra event or stock change. |
| DG-10 | High | Rejected action loses quantity and hides recoverable instructions | User-facing stock conflict, preserves typed quantity, leaves only original order, SQL reconciles. |

**Gate:** typecheck and full suite must exit zero, all named risks must pass in their respective projects, and no unexpected/flaky/skipped executions are accepted. A critical defect is a no-go even if most checks are green. A single failed execution remains visible because test retries are disabled. Current test matrix has 13 API/DB executions, plus four browser cases repeated at 1440×900 and 390×844 (21 total).

## Manual exploratory charter: stock at shift handoff

1. With a new database, create a quantity-8 order and confirm that a quantity-1 reservation is rejected.
2. Open a second tab. Pack or cancel in the first, then act on the stale control in the second. Check the message and whether the queue recovers without manual reload.
3. Cancel a packed order; refresh both tabs; compare visible available units with the read-only SQL result.
4. Use only keyboard to reserve and navigate the order actions. Confirm focus remains visible and is moved to Refresh after the acted-on button disappears.
5. Record environment, last successful step, observation, screenshot/server log, and what remains untested. Do not write into the application DB while investigating.

This charter is a manual follow-up guide; automated overlapping coverage is recorded separately. No claim is made that an operator or external customer ran the charter.

## Verification limits and next release work

- Covered: one SKU; local SQLite transactions; Chromium and two viewport sizes; synthetic test data; selected keyboard and state behavior. Simultaneous-request tests are not throughput or locking benchmarks.
- Deferred: authentication and permissions, real device or cross-browser matrix, full accessibility audit, timezone and multi-warehouse issues, external carrier/payment integrations, crash recovery before storage commit, migrations under live load.
- Duplicate **state transition** rejection is tested. This does not implement idempotency keys for reservation creation or remote integrations.
- The workflow definition is included. Local execution is not evidence of a hosted Actions run.
- If moved closer to production, prioritize a staging backend using the target DB, role and carrier integration contracts, and race/fault injection at actual service boundaries before wider launch.

## Why these tests

- [Topstep Junior SDET](https://job-boards.greenhouse.io/topsteptrader/jobs/8228651003) emphasizes risk-centered Playwright/TypeScript UI/API tests, CI triage and precise defect evidence; its posting counts substantial projects toward experience. It is a US job, not a claim of applicant eligibility.
- [Valtech Software Test Engineer](https://job-boards.greenhouse.io/valtech/jobs/5025604101) describes testing retail order and inventory flows across system boundaries, retesting defects and preparing release evidence. The portfolio borrows the testing problem, not the employer's software.
- [Mitratech Software Engineer II, In Test](https://job-boards.greenhouse.io/mitratech/jobs/8403222) combines API/browser automation, manual test design, SQL validation and CI investigation; it is a different experience level.
- [Playwright best practices](https://playwright.dev/docs/best-practices) guided independent fixtures, resilient user-facing locators and failure traces. [GitHub Actions artifact guidance](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts) informed the named CI evidence bundle.
