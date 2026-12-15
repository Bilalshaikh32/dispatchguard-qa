# DG-B01 · Cancellation updates the order but leaks stock

**Severity:** Critical for the demo's warehouse desk.  
**Candidate decision:** NO-GO.  
**Retest decision:** GO for the defined local synthetic scope, not a production release.

## Reproduction

Environment: one fresh SQLite DB; SKU BX-01; capacity 8; Chromium 143.0.7499.0 at 1440×900 and 390×844. The problem was deliberately represented in the initial portfolio candidate as a business defect. No real customer or company incident is implied.

1. Start the candidate build and open the warehouse desk. Confirm 8 available.
2. Reserve 3 units. Confirm order is RESERVED and availability becomes 5.
3. Cancel order #1. Confirm the cancellation notice and CANCELLED status.
4. Compare the stock counter and run `python tests/inspect_db.py <path-to-db>`.

| Observation | Expected | Candidate | Corrected build |
|---|---:|---:|---:|
| First cancel HTTP status | 200 | 200 | 200 |
| Repeat cancel HTTP status | 409 | 409 | 409 |
| Available units after cancellation | 8 | 5 | 8 |
| Held units after cancellation | 0 | 0 | 0 |
| SQL stock discrepancy | 0 | 3 | 0 |
| Events for RESERVED→CANCELLED | 2 | 2 | 2 |
| Events for RESERVED→PACKED→CANCELLED | 3 | 3 | 3 |

![Observed candidate failure: order #1 is cancelled but the board still reports five of eight available](evidence/candidate-cancellation.png)

**Impact:** The operator can see a successful cancellation while three physical units remain unavailable to future orders. A green API status or correct status badge is not enough to conclude the warehouse state is correct.

**Root cause:** The candidate transaction changed the order state and appended an event, but it did not reverse the stock deduction. The API and UI faithfully reported outputs from those persisted rows; neither was the cause.

**Repair:** Put the stock return under the same writer lock as the guarded state change and event append. Because CANCELLED is terminal, a repeated request fails before updating the ledger. The existing CHECK constraints also reject a balance above capacity.

## Re-run both sides

On GitHub, the [`candidate-red` branch](https://github.com/Bilalshaikh32/dispatchguard-qa/tree/candidate-red) preserves the tested pre-fix source. The separate Git bundle uses a local tag with the same name. Recorded commit IDs in the raw observations are from that local Git history; the GitHub branch has the same pre-fix file tree. A flat source ZIP does not contain Git history.

```sh
git fetch origin candidate-red
git worktree add --detach ../dispatchguard-red FETCH_HEAD
cd ../dispatchguard-red
npm ci
npx playwright install chromium
python tools/release_gate.py
# Expected exit 1: the cancellation risk should block this candidate.
```

Then return to the fixed checkout and run the same gate. Before: **16 passed, 5 failed**. After: **21 passed, 0 failed**. The focused failure maps to two API cancellation states, the pack/cancel race, and both browser scenarios. Compare [candidate decision](evidence/candidate-no-go.md), [fixed decision](evidence/fixed-go.md) and [captured SQL/HTTP observations](evidence/observations.json).
