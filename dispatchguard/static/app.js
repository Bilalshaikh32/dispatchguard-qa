"use strict";
const form = document.querySelector("#reserve-form");
const reserve = form.querySelector("button");
const quantity = document.querySelector("#quantity");
const list = document.querySelector("#orders");
const message = document.querySelector("#message");
const refresh = document.querySelector("#refresh");
let busy = false;

function notice(text, tone = "info") {
  message.textContent = text;
  message.dataset.tone = tone;
}

async function api(route, data) {
  const response = await fetch(route, data === undefined ? undefined : {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error.message);
  return result;
}

function button(label, kind, callback) {
  const result = document.createElement("button");
  result.type = "button";
  result.textContent = label;
  if (kind) result.className = kind;
  result.addEventListener("click", callback);
  return result;
}

function draw(board) {
  document.querySelector("#stock").textContent = board.inventory.available;
  document.querySelector("#stock-meter").value = board.inventory.available;
  document.querySelector("#capacity").textContent = "of " + board.inventory.capacity + " available";
  document.querySelector("#empty").hidden = board.orders.length !== 0;
  list.replaceChildren();
  for (const order of board.orders) {
    const item = document.createElement("li");
    item.className = "order";
    item.setAttribute("aria-label", "Order #" + order.id);
    const label = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = "Order #" + order.id;
    const state = document.createElement("span");
    state.className = "badge";
    state.dataset.state = order.state;
    state.textContent = order.state;
    heading.append(state);
    const description = document.createElement("p");
    description.textContent = order.quantity + " unit(s) · " + order.sku;
    label.append(heading, description);
    item.append(label);
    const actions = document.createElement("div");
    actions.className = "order-actions";
    function offer(label, target, style = "") {
      actions.append(button(label, style, () => perform(
        () => api("/api/orders/" + order.id + "/transition", {to: target}),
        () => "Order #" + order.id + " marked " + target.toLowerCase() + "."
      )));
    }
    if (order.state === "RESERVED") offer("Pack", "PACKED");
    if (order.state === "PACKED") offer("Dispatch", "DISPATCHED");
    if (order.state === "RESERVED" || order.state === "PACKED") offer("Cancel", "CANCELLED", "cancel");
    item.append(actions);
    list.append(item);
  }
}

function setBusy(value) {
  busy = value;
  reserve.disabled = value;
  refresh.disabled = value;
  for (const action of list.querySelectorAll("button")) action.disabled = value;
}

async function perform(operation, success) {
  if (busy) return;
  const focusedInQueue = list.contains(document.activeElement);
  setBusy(true);
  let result, operationError;
  try {
    try {
      result = await operation();
    } catch (error) {
      operationError = error;
    }
    try {
      draw(await api("/api/board"));
    } catch {
      const outcome = operationError ? "Action not confirmed." : "Action saved.";
      notice(outcome + " Board refresh failed. Try Refresh board before acting again.", "error");
      return;
    }
    if (operationError) notice(operationError.message, "error");
    else notice(success(result));
  } finally {
    setBusy(false);
    if (focusedInQueue) refresh.focus();
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  perform(() => api("/api/orders", {quantity: quantity.valueAsNumber}), order => "Reserved order #" + order.id + ".");
});
refresh.addEventListener("click", () => perform(() => Promise.resolve(), () => "Board refreshed."));
perform(() => Promise.resolve(), () => "Board ready.");
