import { readFileSync } from "node:fs";
import { isMain } from "./is-main.mjs";

// One eligible paid order per key, one destination's accepted purchase events.
// Count affected keys per category, never print order identifiers.
function indexRows(rows, source) {
  if (!Array.isArray(rows)) throw Error(source + " must be an array");
  const index = new Map();
  for (const [i, row] of rows.entries()) {
    if (typeof row?.id !== "string" || !row.id || row.id.trim() !== row.id ||
        !Number.isSafeInteger(row.amountMinor) || row.amountMinor < 0 ||
        typeof row.currency !== "string" || !/^[A-Z]{3}$/.test(row.currency)) {
      throw Error(`Invalid ${source}[${i}]: expected id, amountMinor and currency`);
    }
    if (!index.has(row.id)) index.set(row.id, []);
    else if (source === "orders") throw Error(`duplicate order at orders[${i}]`);
    index.get(row.id).push(row);
  }
  return index;
}

export function reconcileOrders({ orders, receipts }) {
  const paid = indexRows(orders, "orders");
  const received = indexRows(receipts, "receipts");
  const result = { status: "unverified", orders: orders.length, receipts: receipts.length,
    matched: 0, missing: 0, duplicate: 0, unexpected: 0, amountMismatch: 0, currencyMismatch: 0 };
  for (const id of paid.keys()) if (!received.has(id)) result.missing++;
  for (const [id, events] of received) {
    if (events.length > 1) result.duplicate++;
    if (!paid.has(id)) {
      result.unexpected++;
      continue;
    }
    const [order] = paid.get(id);
    const amountMismatch = events.some(event => event.amountMinor !== order.amountMinor);
    const currencyMismatch = events.some(event => event.currency !== order.currency);
    if (amountMismatch) result.amountMismatch++;
    if (currencyMismatch) result.currencyMismatch++;
    if (events.length === 1 && !amountMismatch && !currencyMismatch) result.matched++;
  }
  if (orders.length || receipts.length) {
    result.status = result.matched === orders.length && result.matched === receipts.length ? "matched" : "discrepancy";
  }
  return result;
}

if (isMain(import.meta.url)) {
  try {
    const input = readFileSync(process.argv[2], "utf8");
    console.log(JSON.stringify(reconcileOrders(JSON.parse(input)), null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? "Invalid tracking JSON" : error.message);
    process.exitCode = 1;
  }
}
