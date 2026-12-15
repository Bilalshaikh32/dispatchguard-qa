import { type APIRequestContext } from "@playwright/test";
import { test, expect } from "./fixtures";

const create = (request: APIRequestContext, url: string, quantity: unknown) =>
  request.post(url + "/api/orders", { data: { quantity } });
const transition = (request: APIRequestContext, url: string, id: number, to: unknown) =>
  request.post(url + "/api/orders/" + id + "/transition", { data: { to } });

test("DG-01 · reserve, pack and dispatch preserve inventory and audit order", async ({ request, warehouse }) => {
  const created = await create(request, warehouse.url, 3);
  expect(created.status()).toBe(201);
  const order = await created.json();
  expect(order).toEqual({ id: 1, sku: "BX-01", quantity: 3, state: "RESERVED" });
  expect(await warehouse.reconcile("reserved")).toEqual({
    sku: "BX-01", capacity: 8, available: 5, held: 3, dispatched: 0, discrepancy: 0, order_count: 1, event_count: 1,
  });
  expect((await transition(request, warehouse.url, order.id, "PACKED")).status()).toBe(200);
  expect(await warehouse.reconcile("packed")).toMatchObject({ available: 5, held: 3, dispatched: 0, discrepancy: 0, event_count: 2 });
  const shipped = await transition(request, warehouse.url, order.id, "DISPATCHED");
  expect(shipped.status()).toBe(200);
  expect(await shipped.json()).toMatchObject({ state: "DISPATCHED" });
  const details = await request.get(warehouse.url + "/api/orders/" + order.id);
  expect(await details.json()).toMatchObject({ events: [
    { from: null, to: "RESERVED" }, { from: "RESERVED", to: "PACKED" }, { from: "PACKED", to: "DISPATCHED" },
  ] });
  expect(await warehouse.reconcile("dispatched")).toMatchObject({ available: 5, held: 0, dispatched: 3, discrepancy: 0, event_count: 3 });
  const cancel = await transition(request, warehouse.url, order.id, "CANCELLED");
  expect(cancel.status()).toBe(409);
  expect(await warehouse.reconcile("terminal-unchanged")).toMatchObject({ available: 5, dispatched: 3, discrepancy: 0, event_count: 3 });
});

for (const quantity of [0, 9, -1, 1.5, "2", true, null]) {
  test("DG-02 · reject out-of-contract quantity " + JSON.stringify(quantity), async ({ request, warehouse }) => {
    const response = await create(request, warehouse.url, quantity);
    expect(response.status()).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "BAD_QUANTITY" } });
    expect(await warehouse.reconcile("no-write")).toMatchObject({ available: 8, order_count: 0, event_count: 0, discrepancy: 0 });
  });
}

test("DG-03 · competing requests against the final units cannot oversell", async ({ request, warehouse }) => {
  const start = await create(request, warehouse.url, 5);
  expect(start.status()).toBe(201);
  const candidates = await Promise.all([1, 2].map(() => create(request, warehouse.url, 3)));
  expect(candidates.map(response => response.status()).sort()).toEqual([201, 409]);
  const loser = candidates.find(response => response.status() === 409)!;
  expect(await loser.json()).toMatchObject({ error: { code: "INSUFFICIENT_STOCK" } });
  expect(await warehouse.reconcile("competing-claims")).toMatchObject({
    available: 0, held: 8, dispatched: 0, discrepancy: 0, order_count: 2, event_count: 2,
  });
});

for (const start of ["RESERVED", "PACKED"]) {
  test("DG-04 · cancel from " + start + " restores inventory exactly once", async ({ request, warehouse }, info) => {
    const order = await (await create(request, warehouse.url, 3)).json();
    if (start === "PACKED") expect((await transition(request, warehouse.url, order.id, "PACKED")).status()).toBe(200);
    const cancelled = await transition(request, warehouse.url, order.id, "CANCELLED");
    expect(cancelled.status()).toBe(200);
    expect(await cancelled.json()).toMatchObject({ state: "CANCELLED" });
    const replay = await transition(request, warehouse.url, order.id, "CANCELLED");
    expect(replay.status()).toBe(409);
    const expectedEvents = start === "PACKED" ? 3 : 2;
    const ledger = await warehouse.reconcile("cancel-and-repeat");
    const details = await (await request.get(warehouse.url + "/api/orders/" + order.id)).json();
    await info.attach("cancellation-http.json", { body: JSON.stringify({ first: cancelled.status(), repeated: replay.status(), details }, null, 2), contentType: "application/json" });
    expect(details.events.at(-1)).toEqual({ from: start, to: "CANCELLED" });
    expect(ledger).toMatchObject({ available: 8, held: 0, dispatched: 0, discrepancy: 0, event_count: expectedEvents });
  });
}

test("DG-05 · reject skipped states, unknown orders and malformed request bodies", async ({ request, warehouse }) => {
  const { id } = await (await create(request, warehouse.url, 2)).json();
  const skip = await transition(request, warehouse.url, id, "DISPATCHED");
  expect(skip.status()).toBe(409);
  expect(await skip.json()).toMatchObject({ error: { code: "STATE_CONFLICT" } });
  const unknown = await transition(request, warehouse.url, 999, "PACKED");
  expect(unknown.status()).toBe(404);
  expect(await unknown.json()).toMatchObject({ error: { code: "ORDER_NOT_FOUND" } });
  expect((await transition(request, warehouse.url, id, "RELEASED")).status()).toBe(422);
  const malformed = await request.post(warehouse.url + "/api/orders", { headers: { "Content-Type": "application/json" }, data: Buffer.from("{") });
  expect(malformed.status()).toBe(400);
  expect(await malformed.json()).toMatchObject({ error: { code: "MALFORMED_JSON" } });
  expect(await warehouse.reconcile("invalid-transitions")).toMatchObject({ available: 6, held: 2, order_count: 1, event_count: 1, discrepancy: 0 });
});

test("DG-06 · simultaneous pack and cancel yield a valid serial audit trail", async ({ request, warehouse }) => {
  const { id } = await (await create(request, warehouse.url, 2)).json();
  const [pack, cancel] = await Promise.all([
    transition(request, warehouse.url, id, "PACKED"),
    transition(request, warehouse.url, id, "CANCELLED"),
  ]);
  expect(cancel.status()).toBe(200);
  expect([200, 409]).toContain(pack.status());
  const details = await (await request.get(warehouse.url + "/api/orders/" + id)).json();
  expect(details.state).toBe("CANCELLED");
  const expected = pack.status() === 200
    ? [{ from: null, to: "RESERVED" }, { from: "RESERVED", to: "PACKED" }, { from: "PACKED", to: "CANCELLED" }]
    : [{ from: null, to: "RESERVED" }, { from: "RESERVED", to: "CANCELLED" }];
  expect(details.events).toEqual(expected);
  expect(await warehouse.reconcile("concurrent-transitions")).toMatchObject({
    available: 8, held: 0, discrepancy: 0, order_count: 1, event_count: expected.length,
  });
});
