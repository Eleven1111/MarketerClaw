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
  ]) {
    const r = spawnSync("node", [CLI, ...args], { encoding: "utf-8" });
    assert.equal(r.status, 1, `expected exit 1 for ${args.join(" ")}, got ${r.status} (${r.stdout})`);
  }
});
