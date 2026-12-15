# DispatchGuard

**Release QA for a warehouse workflow: available stock must match what the operator can actually dispatch.**

DispatchGuard is a standalone portfolio project with a synthetic warehouse application, TypeScript/Playwright browser and API suites, and a read-only SQLite reconciliation query. It follows one release decision from a reproducible defect through a fix and retest. No warehouse client, real inventory, customer data, or hosted service is involved.

> **Defect DG-B01:** Cancelling a three-unit reservation returned HTTP 200 and showed **CANCELLED**, but available stock stayed at **5** out of **8**. The API alone looked healthy. The browser and independent SQL query proved a three-unit discrepancy. The fixed build reinstates the three units in the same transaction that changes the order state.

**Start here:** [Defect & retest](docs/defect-dg-b01.md) · [Risk and test matrix](docs/test-strategy.md) · [Raw observations](docs/evidence/observations.json) · [API contract](docs/api.md)

![Verified DispatchGuard desktop run, showing a dispatched order and the reconciled remaining stock](docs/evidence/desktop-dispatch.png)

## Try it

Use **Python 3.12+** and **Node.js 22+**. The app itself only uses the Python standard library.

```sh
python -m dispatchguard.server
```

Open [http://127.0.0.1:8472](http://127.0.0.1:8472). Reserve 3, observe 5 units remaining, cancel the order, and verify the stock returns to 8. Repeat from a packed order and compare with a dispatched order, which cannot be cancelled. Use a different `--db` path for a fresh desk; Python creates the database automatically. On Windows use `py -3.12` if `python` is not available.

## Run the release gate

```sh
npm ci
npx playwright install chromium
python tools/release_gate.py
npm run report
```

On Linux install system prerequisites with `npx playwright install --with-deps chromium` if Chromium cannot start. `PYTHON` can point to a Python binary for Playwright's subprocesses (otherwise `python3` on Unix and `python` on Windows). `CHROMIUM_EXECUTABLE_PATH` is an optional override for an existing compatible Chromium binary.

The gate typechecks the suites, runs all API and browser projects, and writes `release-evidence/decision.md` plus JSON and complete stdout logs. Playwright writes an HTML report, JUnit, SQL attachments, service logs, and failure traces. Read an individual local trace with `npx playwright show-trace <trace.zip>`. The GitHub workflow uploads **DispatchGuard release evidence** per run as `dispatchguard-release-evidence-<run number>`.

Useful smaller checks:

```sh
npm run test:api
npm run test:browser
npx playwright test --grep DG-04 --project=api-db
python tests/inspect_db.py .local/dispatchguard.sqlite
```

## Why this is a QA project, not just a warehouse demo

| Review layer | What it proves |
|---|---|
| Browser + operator flow | Visible state, keyboard entry, focus recovery, stale tab conflicts, and reload persistence at two Chromium viewports. |
| HTTP contract | State transitions, boundary values, request failures, and stable rejection codes. |
| SQL | Persisted inventory reconciles independently of the application API. Rejected or repeated commands do not create extra events. |
| Release process | A reproducible no-go, evidence-led repair, risk coverage, and a CI-readable go/no-go decision. |

Each automated case uses a fresh SQLite database and a loopback listener with an OS-assigned port. No shared seed server, fixed test ports, external calls, or time-based sleeps.

**Verification scope:** local Chromium desktop and narrow viewport, not real mobile hardware, Safari, or Firefox. This is not a production WMS, security audit, full accessibility audit, load benchmark, nor proof of employer acceptance. It is an AI-assisted portfolio build with actual test evidence; see the run record and known limits in [Test strategy](docs/test-strategy.md).
