"""Transactions for a single synthetic product; every command owns its transaction."""

import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

CAPACITY = 8
SKU = "BX-01"
NEXT = {
    "RESERVED": frozenset(("PACKED", "CANCELLED")),
    "PACKED": frozenset(("DISPATCHED", "CANCELLED")),
    "DISPATCHED": frozenset(),
    "CANCELLED": frozenset(),
}


class DomainError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


def connect(path):
    db = sqlite3.connect(path, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def initialize(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as db, db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS inventory (
                sku TEXT PRIMARY KEY,
                capacity INTEGER NOT NULL CHECK (capacity > 0),
                available INTEGER NOT NULL CHECK (available BETWEEN 0 AND capacity)
            );
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY,
                sku TEXT NOT NULL REFERENCES inventory(sku),
                quantity INTEGER NOT NULL CHECK (quantity > 0),
                state TEXT NOT NULL CHECK (state IN ('RESERVED','PACKED','DISPATCHED','CANCELLED'))
            );
            CREATE TABLE IF NOT EXISTS order_event (
                seq INTEGER PRIMARY KEY,
                order_id INTEGER NOT NULL REFERENCES orders(id),
                previous TEXT,
                next TEXT NOT NULL
            );
        """)
        db.execute("INSERT OR IGNORE INTO inventory VALUES (?, ?, ?)", (SKU, CAPACITY, CAPACITY))


@contextmanager
def write(path):
    with closing(connect(path)) as db, db:
        # Get the writer lock before reading decisions that subsequent writes depend on.
        db.execute("BEGIN IMMEDIATE")
        yield db


def row(db, order_id):
    order = db.execute("SELECT id, sku, quantity, state FROM orders WHERE id = ?", (order_id,)).fetchone()
    if order is None:
        raise DomainError(404, "ORDER_NOT_FOUND", "Order not found.")
    return dict(order)


def snapshot(path):
    with closing(connect(path)) as db, db:
        db.execute("BEGIN")
        return {
            "inventory": dict(db.execute("SELECT * FROM inventory WHERE sku = ?", (SKU,)).fetchone()),
            "orders": [dict(order) for order in db.execute("SELECT * FROM orders ORDER BY id")],
        }


def order_details(path, order_id):
    with closing(connect(path)) as db, db:
        db.execute("BEGIN")
        order = row(db, order_id)
        order["events"] = [
            {"from": event["previous"], "to": event["next"]}
            for event in db.execute("SELECT previous, next FROM order_event WHERE order_id = ? ORDER BY seq", (order_id,))
        ]
        return order


def reserve(path, quantity):
    if type(quantity) is not int or quantity < 1 or quantity > CAPACITY:
        raise DomainError(422, "BAD_QUANTITY", f"Quantity must be an integer from 1 to {CAPACITY}.")
    with write(path) as db:
        stock = db.execute("SELECT available FROM inventory WHERE sku = ?", (SKU,)).fetchone()["available"]
        if quantity > stock:
            raise DomainError(409, "INSUFFICIENT_STOCK", f"Only {stock} unit(s) are available.")
        db.execute("UPDATE inventory SET available = available - ? WHERE sku = ?", (quantity, SKU))
        order_id = db.execute("INSERT INTO orders (sku, quantity, state) VALUES (?, ?, 'RESERVED')", (SKU, quantity)).lastrowid
        db.execute("INSERT INTO order_event (order_id, previous, next) VALUES (?, NULL, 'RESERVED')", (order_id,))
        return row(db, order_id)


def transition(path, order_id, target):
    if not isinstance(target, str) or target not in {"PACKED", "DISPATCHED", "CANCELLED"}:
        raise DomainError(422, "BAD_STATE", "Target state must be PACKED, DISPATCHED or CANCELLED.")
    with write(path) as db:
        current = row(db, order_id)
        if target not in NEXT[current["state"]]:
            raise DomainError(409, "STATE_CONFLICT", f"Order #{order_id} is {current['state'].lower()}; it cannot be moved to {target.lower()}.")
        if target == "CANCELLED":
            # Return the original reservation under the same writer lock as its state and event.
            db.execute("UPDATE inventory SET available = available + ? WHERE sku = ?",
                       (current["quantity"], current["sku"]))
        db.execute("UPDATE orders SET state = ? WHERE id = ?", (target, order_id))
        db.execute("INSERT INTO order_event (order_id, previous, next) VALUES (?, ?, ?)", (order_id, current["state"], target))
        return row(db, order_id)
