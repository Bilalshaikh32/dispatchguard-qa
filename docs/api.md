# Local HTTP contract

The server binds to `127.0.0.1`; the persisted DB is created from an empty path on startup. Use only synthetic data. There are no authentication, account, outbound or deployment surfaces.

| Verb/path | Input | Success |
|---|---|---|
| GET `/health` | — | `200 {"status":"ready"}` |
| GET `/api/board` | — | `200`, stock snapshot and ordered order list |
| POST `/api/orders` | JSON `{"quantity":3}` | `201`, order with numeric ID, SKU, quantity and RESERVED state |
| GET `/api/orders/{id}` | Positive integer ID | `200`, order and ordered event list |
| POST `/api/orders/{id}/transition` | JSON `{"to":"PACKED"}` | `200`, updated order |

Legal state flow:

```text
[reserve] -> RESERVED -> PACKED -> DISPATCHED
                  |          |
                  +----------+----> CANCELLED
```

Transition calls return HTTP 409 if the current state disallows the target. Both terminal states reject every transition, including attempts to repeat the terminal state. Unknown order IDs return 404. Unknown target strings or invalid quantities return 422. Bad JSON syntax returns 400; a valid array/string that cannot represent an object returns 422. A write without JSON media type returns 415. Errors have shape `{"error":{"code":"STATE_CONFLICT","message":"…"}}`.

Writes use an immediate SQLite transaction so the authoritative read, validation, inventory update and event append have a single serial writer outcome. Reads of multiple tables use one snapshot. See [the independent query](../tests/reconcile.sql) for the accounting assertion. This project does not implement a multi-tenant or live warehouse contract.
