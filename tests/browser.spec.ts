import { test, expect } from "./fixtures";

test("DG-07 · a keyboard-initiated reservation can reach dispatch and survive reload", async ({ page, warehouse }, info) => {
  await page.goto(warehouse.url);
  const stock = page.getByLabel("Available units");
  await expect(stock).toHaveText("8");
  await page.getByRole("spinbutton", { name: "Units to reserve" }).fill("2");
  await page.getByRole("spinbutton", { name: "Units to reserve" }).press("Tab");
  const reserve = page.getByRole("button", { name: "Reserve units" });
  await expect(reserve).toBeFocused();
  await reserve.press("Enter");
  const order = page.getByRole("listitem", { name: "Order #1" });
  await expect(order).toContainText("RESERVED");
  await expect(stock).toHaveText("6");
  await order.getByRole("button", { name: "Pack" }).click();
  await expect(order).toContainText("PACKED");
  await expect(page.getByRole("button", { name: "Refresh board" })).toBeFocused();
  await order.getByRole("button", { name: "Dispatch" }).click();
  await expect(order).toContainText("DISPATCHED");
  await expect(order.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await page.reload();
  await expect(order).toContainText("DISPATCHED");
  await expect(stock).toHaveText("6");
  expect(await warehouse.reconcile("browser-dispatch")).toMatchObject({ available: 6, held: 0, dispatched: 2, discrepancy: 0 });
  await info.attach("verified-dispatch.png", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("DG-08 · cancelling returns stock in the same browser view", async ({ page, warehouse }) => {
  await page.goto(warehouse.url);
  const stock = page.getByLabel("Available units");
  await expect(stock).toHaveText("8");
  await page.getByRole("spinbutton", { name: "Units to reserve" }).fill("3");
  await page.getByRole("button", { name: "Reserve units" }).click();
  await expect(stock).toHaveText("5");
  const order = page.getByRole("listitem", { name: "Order #1" });
  await order.getByRole("button", { name: "Cancel" }).click();
  await expect(order).toContainText("CANCELLED");
  await expect(page.getByRole("status").filter({ hasText: "marked cancelled" })).toBeVisible();
  await expect(stock).toHaveText("8", { timeout: 2_000 });
  expect(await warehouse.reconcile("browser-cancel")).toMatchObject({ available: 8, held: 0, discrepancy: 0, event_count: 2 });
});

test("DG-09 · stale view receives a readable conflict, then refreshes", async ({ page, context, warehouse }) => {
  await page.goto(warehouse.url);
  await expect(page.getByLabel("Available units")).toHaveText("8");
  await page.getByRole("button", { name: "Reserve units" }).click();
  await expect(page.getByRole("listitem", { name: "Order #1" })).toContainText("RESERVED");
  const stale = await context.newPage();
  await stale.goto(warehouse.url);
  const staleOrder = stale.getByRole("listitem", { name: "Order #1" });
  await expect(staleOrder).toContainText("RESERVED");
  await page.getByRole("button", { name: "Pack" }).click();
  await expect(page.getByRole("listitem", { name: "Order #1" })).toContainText("PACKED");
  await page.getByRole("button", { name: "Dispatch" }).click();
  await expect(page.getByRole("listitem", { name: "Order #1" })).toContainText("DISPATCHED");
  await staleOrder.getByRole("button", { name: "Cancel" }).click();
  await expect(stale.getByRole("status").filter({ hasText: "it cannot be moved to cancelled" })).toBeVisible();
  await expect(staleOrder).toContainText("DISPATCHED");
  await expect(staleOrder.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  expect(await warehouse.reconcile("stale-ui-conflict")).toMatchObject({ available: 7, dispatched: 1, discrepancy: 0, event_count: 3 });
});

test("DG-10 · rejected reservation preserves input and communicates available units", async ({ page, warehouse }) => {
  await page.goto(warehouse.url);
  await expect(page.getByLabel("Available units")).toHaveText("8");
  const field = page.getByRole("spinbutton", { name: "Units to reserve" });
  const reserve = page.getByRole("button", { name: "Reserve units" });
  await field.fill("7");
  await reserve.click();
  await expect(page.getByLabel("Available units")).toHaveText("1");
  await field.fill("2");
  await reserve.click();
  await expect(page.getByRole("status").filter({ hasText: "Only 1 unit(s) are available" })).toBeVisible();
  await expect(field).toHaveValue("2");
  await expect(page.locator("#orders").getByRole("listitem")).toHaveCount(1);
  expect(await warehouse.reconcile("ui-stock-conflict")).toMatchObject({ available: 1, held: 7, discrepancy: 0, event_count: 1 });
});
