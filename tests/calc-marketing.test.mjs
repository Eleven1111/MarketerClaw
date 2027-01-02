import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  calcAbTest,
  calcMdeSampleSize,
  calcUnitEconomics,
  calcLivestreamGpm,
  calcClv,
} from "../scripts/calc-marketing.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "scripts", "calc-marketing.mjs");

test("calcAbTest detects statistically significant lift with clean 50/50 split", () => {
  const res = calcAbTest({ n1: 5000, c1: 120, n2: 5020, c2: 165 });
  assert.equal(res.significant, true);
  assert.equal(res.srm.alert, false);
  assert.ok(res.z_score > 2.5 && res.z_score < 2.8);
  assert.ok(res.p_value < 0.01);
  assert.ok(res.ci[0] > 0);
});

test("calcAbTest triggers SRM alert on heavily skewed traffic allocation", () => {
  const res = calcAbTest({ n1: 5000, c1: 150, n2: 6500, c2: 240 });
  assert.equal(res.srm.alert, true);
  assert.ok(res.srm.p_value < 0.001);
  assert.match(res.verdict, /INVALID_SRM/);
});

test("calcAbTest marks small noisy difference as inconclusive", () => {
  const res = calcAbTest({ n1: 1000, c1: 30, n2: 1010, c2: 33 });
  assert.equal(res.significant, false);
  assert.match(res.verdict, /INCONCLUSIVE/);
});

test("calcMdeSampleSize computes realistic per-variant sample size", () => {
  const res = calcMdeSampleSize({ baseline: 0.025, mde: 0.15, alpha: 0.05, power: 0.8 });
  assert.ok(res.sample_per_variant > 28000 && res.sample_per_variant < 30500);
  assert.equal(res.total_sample_two_arm, res.sample_per_variant * 2);
});

test("calcUnitEconomics calculates contribution margin and break-even ROAS accurately", () => {
  const res = calcUnitEconomics({
    price: 200,
    cogs: 40,
    shipping: 15,
    platformPct: 5,
    returnPct: 10,
    taxPct: 5,
  });
  // effectiveRevenue = 180; effectiveCogs = 36; platformFee = 9; tax = 9; shipping = 15; total = 69; CM = 111
  assert.equal(res.effective_revenue_after_returns, 180);
  assert.equal(res.contribution_margin, 111);
  assert.equal(res.break_even_roas, 1.8);
  assert.equal(res.max_cpa_at_target, 111);
});

test("calcUnitEconomics flags negative contribution margin without dividing by zero", () => {
  const res = calcUnitEconomics({ price: 50, cogs: 45, shipping: 10 });
  assert.ok(res.contribution_margin < 0);
  assert.equal(res.break_even_roas, null);
});

test("calcLivestreamGpm computes GPM, UV value, CTR, CVR, and ad ROI", () => {
  const res = calcLivestreamGpm({ gmv: 28000, views: 10000, clicks: 1200, orders: 140, adSpend: 7000 });
  assert.equal(res.gpm, 2800);
  assert.equal(res.uv_value, 2.8);
  assert.equal(res.aov, 200);
  assert.equal(res.ctr_pct, 12);
  assert.equal(res.ad_roi, 4);
});

test("CLI runs unit-econ subcommand and returns valid JSON", () => {
  const r = spawnSync("node", [CLI, "unit-econ", "--price", "100", "--cogs", "30", "--shipping", "10"], {
    encoding: "utf-8",
  });
  assert.equal(r.status, 0, r.stderr);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.contribution_margin, 60);
  assert.equal(parsed.break_even_roas, 1.67);
});

test("CLI exits non-zero on missing required flags or negative percentages", () => {
  for (const args of [
    ["unit-econ", "--price", "100"], // missing --cogs
    ["ab-test", "--n1", "1000", "--n2", "1000", "--c2", "50"], // missing --c1
    ["gpm", "--views", "1000"], // missing --gmv
    ["unit-econ", "--price", "100", "--cogs", "30", "--platform-pct", "-50"], // negative pct
    ["clv", "--model", "ecommerce", "--aov", "200", "--margin-pct", "0", "--orders-per-year", "3", "--annual-retention-pct", "50"], // zero margin
    ["clv", "--model", "unknown", "--margin-pct", "40"], // invalid model
  ]) {
    const r = spawnSync("node", [CLI, ...args], { encoding: "utf-8" });
    assert.equal(r.status, 1, `expected exit 1 for ${args.join(" ")}, got ${r.status} (${r.stdout})`);
  }
});

test("calcClv ecommerce computes contribution-margin CLV, exact CAC payback, dual guardrails, and sensitivity ranking", () => {
  // Exact hand-verifiable case with 0% discount:
  // Year 1 CM = 200 * 0.5 * 3 = 300 (25/mo); Year 2 CM = 300 * 0.5 = 150 (12.5/mo); 24m total CM = 450
  const exact = calcClv({
    model: "ecommerce",
    aov: 200,
    marginPct: 50,
    ordersPerYear: 3,
    annualRetentionPct: 50,
    cac: 150,
    horizonMonths: 24,
    discountRatePct: 0,
    referralMarginValue: 30,
  });
  assert.equal(exact.revenue_ltv_undiscounted, 900);
  assert.equal(exact.clv_contribution_margin_undiscounted, 450);
  assert.equal(exact.clv_contribution_margin_npv, 450);
  assert.equal(exact.clv_total_with_referral_npv, 480);
  assert.equal(exact.ltv_cac_ratio, 3); // strictly CM NPV / CAC, NOT revenue 900 / 150 = 6
  assert.equal(exact.max_cac_at_3x, 150);
  // First order (100 CM) lands at t=0; remaining 50 CAC recovers in 3.0 months of Year-1 repeats (200/12 per mo).
  assert.equal(exact.payback_months, 3);
  assert.equal(exact.pays_back_within_horizon, true);
  assert.equal(exact.guardrails.ratio_ok, true);
  assert.equal(exact.guardrails.payback_ok, true);
  assert.match(exact.guardrails.verdict, /HEALTHY_SCALE/);
  assert.ok(exact.sensitivity_plus_10pct.length === 4);

  // Discounting reduces NPV below undiscounted CM; high CAC triggers MARGIN_THIN or UNHEALTHY_BOTH
  const disc = calcClv({
    model: "ecommerce",
    aov: 200,
    marginPct: 50,
    ordersPerYear: 3,
    annualRetentionPct: 50,
    cac: 220,
    horizonMonths: 24,
    discountRatePct: 12,
  });
  assert.ok(disc.clv_contribution_margin_npv < disc.clv_contribution_margin_undiscounted);
  assert.equal(disc.payback_months, 7.2);
  assert.equal(disc.guardrails.payback_ok, false);
  assert.equal(disc.guardrails.ratio_ok, false);
  assert.match(disc.guardrails.verdict, /UNHEALTHY_BOTH/);

  // Zero annual retention still counts full Year-1 purchase (not 1/12th)
  const oneYear = calcClv({
    model: "ecommerce",
    aov: 100,
    marginPct: 40,
    ordersPerYear: 2,
    annualRetentionPct: 0,
    horizonMonths: 24,
    discountRatePct: 0,
  });
  assert.equal(oneYear.clv_contribution_margin_undiscounted, 80);
});

test("calcClv saas handles NRR >= 100% cleanly on finite horizon, negative unit econ, and CLI invocation", () => {
  // Net expansion > churn (NRR > 100%) must converge on finite horizon without Infinity/NaN
  const saas = calcClv({
    model: "saas",
    arpu: 100,
    marginPct: 80,
    monthlyChurnPct: 2,
    monthlyExpansionPct: 3,
    cac: 600,
    horizonMonths: 24,
    discountRatePct: 10,
  });
  assert.ok(saas.annualized_nrr_pct > 112);
  assert.ok(saas.clv_contribution_margin_npv > 1800);
  assert.equal(saas.guardrails.ratio_ok, true);
  assert.equal(saas.guardrails.payback_ok, true);
  assert.ok(saas.payback_months > 7 && saas.payback_months < 8);

  // Negative contribution margin (cost-to-serve > gross margin) must flag NEGATIVE_UNIT_ECON
  const neg = calcClv({
    model: "saas",
    arpu: 20,
    marginPct: 50,
    monthlyChurnPct: 5,
    costToServeMonthly: 15,
    cac: 50,
    horizonMonths: 12,
  });
  assert.ok(neg.clv_contribution_margin_npv < 0);
  assert.equal(neg.max_cac_at_3x, 0);
  assert.equal(neg.payback_months, null);
  assert.match(neg.guardrails.verdict, /NEGATIVE_UNIT_ECON/);

  const r = spawnSync(
    "node",
    [
      CLI,
      "clv",
      "--model",
      "ecommerce",
      "--aov",
      "200",
      "--margin-pct",
      "50",
      "--orders-per-year",
      "3",
      "--annual-retention-pct",
      "50",
      "--cac",
      "150",
      "--discount-rate-pct",
      "0",
    ],
    { encoding: "utf-8" }
  );
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.clv_contribution_margin_npv, 450);
  assert.equal(out.payback_months, 3);
});

test("A/B significance waits for both planned groups, preserving SRM precedence", () => {
  const args = { n1: 5000, c1: 120, n2: 5020, c2: 165, plannedNPerGroup: 5010 };
  assert.equal(calcAbTest(args).significant, false);
  assert.match(calcAbTest(args).verdict, /计划样本/);
  assert.equal(calcAbTest({ ...args, plannedNPerGroup: 5000 }).significant, true);
  assert.match(calcAbTest({ ...args, n1: 200 }).verdict, /INVALID_SRM/);
  assert.throws(() => calcAbTest({ ...args, plannedNPerGroup: 0 }));
});

test("returned units incur expected reverse shipping, scrap and retained processing fees", () => {
  const args = { price: 100, cogs: 40, returnPct: 30, returnShipping: 8, scrapPct: 30, paymentPct: 2, nonrefundablePaymentPct: 100 };
  const r = calcUnitEconomics(args);
  assert.equal(r.cost_breakdown.effective_cogs, 31.6);
  assert.equal(r.cost_breakdown.return_shipping, 2.4);
  assert.equal(r.cost_breakdown.payment_fee, 2);
  assert.equal(r.contribution_margin, 34);
  assert.equal(r.break_even_roas, 2.94);
  assert.equal(r.net_break_even_roas, 2.06);
  const withTarget = calcUnitEconomics({ ...args, targetMarginPct: 10 });
  assert.equal(withTarget.max_cpa_at_target, 27);
  assert.equal(withTarget.target_roas, 3.7);
  assert.equal(withTarget.net_target_roas, 2.59);
  for (const invalid of [{ returnShipping: -1 }, { scrapPct: 101 }, { nonrefundablePaymentPct: -1 }])
    assert.throws(() => calcUnitEconomics({ ...args, ...invalid }));
});

test("first-order payback is continuous across CAC boundary and durable goods never invert CLV", () => {
  const args = { aov: 100, marginPct: 50, ordersPerYear: 1.5, annualRetentionPct: 0, cac: 45, discountRatePct: 0 };
  const r = calcClv(args);
  assert.equal(r.first_order_margin, 50);
  assert.equal(r.first_order_payback, true);
  assert.equal(r.payback_months, 0);
  assert.equal(r.guardrails.payback_ok, true);
  assert.equal(r.clv_contribution_margin_undiscounted, 75);
  assert.match(r.guardrails.verdict, /首单已回本/);
  assert.equal(r.top_levers.length, 3);
  assert.equal(calcClv({ ...args, costToServeAnnual: 15 }).first_order_payback, false);
  assert.equal(calcClv({ ...args, cac: 0 }).first_order_payback, null);

  // CAC crossing firstOrderMargin (90 -> 91) must rise smoothly rather than jumping from 0 to 8+ months.
  const atBoundary = calcClv({ aov: 200, marginPct: 50, ordersPerYear: 1.5, costToServeAnnual: 15, annualRetentionPct: 30, cac: 90, horizonMonths: 24 });
  const justOver = calcClv({ aov: 200, marginPct: 50, ordersPerYear: 1.5, costToServeAnnual: 15, annualRetentionPct: 30, cac: 91, horizonMonths: 24 });
  assert.equal(atBoundary.payback_months, 0);
  assert.ok(justOver.payback_months > 0 && justOver.payback_months < 1, `expected smooth payback < 1m, got ${justOver.payback_months}`);

  // Durable goods (ordersPerYear < 1) still collect 1 immediate first order at t=0 without CLV inversion.
  const durable = calcClv({ aov: 2000, marginPct: 50, ordersPerYear: 0.4, costToServeAnnual: 40, annualRetentionPct: 20, cac: 600, horizonMonths: 24, discountRatePct: 0 });
  assert.equal(durable.first_order_margin, 960);
  assert.ok(durable.revenue_ltv_undiscounted >= 2000);
  assert.ok(durable.clv_contribution_margin_undiscounted >= durable.first_order_margin);
});

test("calculator CLI passes plan and return-cost flags through to calculations", () => {
  const run = args => {
    const result = spawnSync("node", [CLI, ...args.split(" ")], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.equal(run("ab-test --n1 5000 --n2 5020 --c1 120 --c2 165 --planned-n-per-group 5100").significant, false);
  const result = run("unit-econ --price 100 --cogs 40 --return-pct 30 --return-shipping 8 --scrap-pct 30 --payment-pct 2 --nonrefundable-payment-pct 100");
  assert.equal(result.contribution_margin, 34);
});
