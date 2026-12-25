import { test } from "node:test";
import assert from "node:assert/strict";
import { routeSkill } from "../scripts/skill-registry.mjs";
import { checkSkillRequirements } from "../scripts/skill-requirements.mjs";

test("tracking and experiment planning respect explicit, mixed and negative requests", () => {
  for (const request of ["排查订单重复上报", "设计埋点方案", "转化追踪审计", "估算实验样本量", "A/B测试", "conversion tracking"]) {
    assert.equal(routeSkill(request), "mc-analytics", request);
  }
  assert.equal(routeSkill("不要埋点方案，只写广告文案"), "mc-copy");
  assert.equal(routeSkill("转化追踪和独立站搭建"), "mc-cmo");
  assert.equal(routeSkill("/mc-dtc 转化追踪"), "mc-dtc");
});

test("design and tracking have separate requirements from measured results", () => {
  const missing = (body, mode) => checkSkillRequirements(body, "mc-analytics", mode).map(r => r.field);
  assert.deepEqual(missing("假设、主指标、护栏指标、随机单位、基线、MDE、样本量、停表条件", "design"), []);
  assert.deepEqual(missing("决策、成功信号、去重键、观察窗口、核验状态", "tracking"), ["接收证据"]);
  assert.deepEqual(missing("Decision, success signal, deduplication key, observation window, receipt evidence, verification status", "tracking"), []);
});

const order = (id, amountMinor = 990, currency = "CNY") => ({ id, amountMinor, currency });
const audit = async (orders, receipts) => (await import("../scripts/reconcile-orders.mjs")).reconcileOrders({ orders, receipts });

test("equal totals can hide missing, duplicate, unexpected and mismatched receipts", async () => {
  const result = await audit(["a","b","c","d"].map(id => order(id)),
    [order("a"), order("a", 991), order("c", 990, "USD"), order("extra")]);
  assert.deepEqual(result, { status: "discrepancy", orders: 4, receipts: 4, matched: 0,
    missing: 2, duplicate: 1, unexpected: 1, amountMismatch: 1, currencyMismatch: 1 });
});

test("zero revenue, opaque IDs, absent evidence and empty exports", async () => {
  const rows = [order("001", 0), order("1"), order("__proto__")];
  assert.equal((await audit(rows, rows)).matched, 3);
  assert.equal((await audit(rows, rows)).status, "matched");
  assert.equal((await audit([], [])).status, "unverified");
  assert.equal((await audit(rows, [])).missing, 3);
  await assert.rejects(audit(rows, undefined), /receipts/);
});

test("reject ambiguous order sources and malformed money or identifiers", async () => {
  await assert.rejects(audit([order("x"), order("x")], []), /duplicate/);
  for (const row of [order(" "), order(1), order("x", -1), order("x", 1.2), order("x", 100, "usd"), null]) {
    await assert.rejects(audit([order("x")], [row]), /receipts/);
  }
});
