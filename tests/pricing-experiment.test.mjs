import { test } from "node:test";
import assert from "node:assert/strict";
import { pricingExperiment } from "../scripts/pricing-experiment.mjs";

const control = { plan: "标准", n: 1000, target: 1000, buyers: 100, revenue: 1000000, refunds: 50000, variableCost: 350000, mature: true };
const variant = { ...control, plan: "轻量", buyers: 160, revenue: 800000, refunds: 80000, variableCost: 420000 };
const input = { unit: "用户", randomized: true, guardrailsPassed: true, control, variant };
const run = changes => pricingExperiment({ ...input, variant: { ...variant, ...changes } });

test("a conversion win can halve contribution per assigned user", () => {
  const report = run({});
  assert.equal(report.conversionOnly.p_value, 0.000066);
  assert.equal(report.control.perUnit, 600);
  assert.equal(report.variant.perUnit, 300);
  assert.equal(report.deltaPerUnit, -300);
  assert.equal(report.decision, "hold");
});

test("positive contribution can only trigger review, even without a conversion change", () => {
  const report = run({ revenue: 1500000, buyers: 100 });
  assert.equal(report.decision, "review");
  assert.equal(report.conversionOnly.p_value, 1);
  assert.equal(report.executionAuthorized, false);
  assert.match(report.note, /仅作描述/);
  assert.equal(pricingExperiment({ ...input, control: { ...control, variableCost: 1500000 },
    variant: { ...variant, variableCost: 800000 } }).decision, "hold");
});

test("incomplete evidence suppresses comparison and statistical claims", () => {
  for (const change of [{ variableCost: null }, { refunds: undefined }, { revenue: -1 },
    { mature: false }, { n: 999 }, { n: 3000 }]) {
    const report = run(change);
    assert.equal(report.decision, "blocked");
    assert.equal(report.deltaPerUnit, null);
    assert.equal(report.conversionOnly, null);
  }
  for (const change of [{ unit: "" }, { randomized: false }, { guardrailsPassed: undefined }]) {
    assert.equal(pricingExperiment({ ...input, ...change }).decision, "blocked");
  }
  assert.equal(run({ variableCost: null }).variant.net, null);
  assert.equal(run({ n: 3000 }).srm.alert, true);
  assert.equal(run({ n: 3000, target: 3000 }).srm.alert, false);
});

test("reject impossible observations and malformed plans", () => {
  for (const change of [{ n: 0 }, { buyers: 1.5 }, { buyers: 1001 }, { refunds: 900000 }, { plan: control.plan }]) {
    assert.throws(() => run(change));
  }
});
