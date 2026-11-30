#!/usr/bin/env node
/**
 * calc-marketing.mjs — Zero-dependency deterministic marketing calculator CLI.
 *
 * Replaces error-prone LLM mental math in mc-analytics, mc-selection,
 * mc-product, mc-dtc, and mc-livestream.
 *
 * Subcommands:
 *   ab-test   --n1 <int> --c1 <int> --n2 <int> --c2 <int> [--alpha 0.05] [--expected-split 0.5]
 *   mde       --baseline <rate> --mde <relative-lift> [--alpha 0.05] [--power 0.80]
 *   unit-econ --price <num> --cogs <num> [--shipping 0] [--platform-pct 0] [--payment-pct 0]
 *             [--return-pct 0] [--tax-pct 0] [--aux-cost 0] [--target-margin-pct 0]
 *   gpm       --gmv <num> --views <int> [--clicks 0] [--orders 0] [--ad-spend 0]
 *
 * Dependencies: none (Node built-in Math only).
 */

// Standard normal CDF via Abramowitz & Stegun 7.1.26 erfc approximation (max error 1.5e-7).
export function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

export function normalCdf(z) {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

// Inverse standard normal CDF (Acklam's rational approximation, accurate < 1.15e-9).
export function normalInv(p) {
  if (!(p > 0 && p < 1)) throw new Error(`Probability must be in (0, 1), got ${p}`);
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416,
  ];
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

const round = (v, digits = 4) =>
  Number.isFinite(v) ? Number(v.toFixed(digits)) : null;

/** Two-proportion A/B z-test + 95% CI + Sample Ratio Mismatch (SRM) chi-square check. */
export function calcAbTest({ n1, c1, n2, c2, alpha = 0.05, expectedSplit = 0.5 }) {
  if (!Number.isFinite(n1) || !Number.isFinite(n2) || !(n1 > 0 && n2 > 0)) {
    throw new Error("n1 and n2 must be finite positive numbers");
  }
  if (!Number.isFinite(c1) || !Number.isFinite(c2) || c1 < 0 || c1 > n1 || c2 < 0 || c2 > n2) {
    throw new Error("c1 and c2 must be finite numbers in [0, n]");
  }
  if (!Number.isFinite(alpha) || !(alpha > 0 && alpha < 1)) throw new Error("alpha must be in (0, 1)");
  if (!Number.isFinite(expectedSplit) || !(expectedSplit > 0 && expectedSplit < 1)) {
    throw new Error("expectedSplit must be in (0, 1)");
  }

  const p1 = c1 / n1;
  const p2 = c2 / n2;
  const diff = p2 - p1;
  const relLift = p1 > 0 ? diff / p1 : null;

  const pPool = (c1 + c2) / (n1 + n2);
  const sePool = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  const z = sePool > 0 ? diff / sePool : 0;
  const pValue = 2 * (1 - normalCdf(Math.abs(z)));

  const zCrit = normalInv(1 - alpha / 2);
  const seUnpooled = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  const ciLow = diff - zCrit * seUnpooled;
  const ciHigh = diff + zCrit * seUnpooled;

  // SRM chi-square (1 df): chi2 = sum((O - E)^2 / E), p = erfc(sqrt(chi2 / 2))
  const total = n1 + n2;
  const e1 = total * expectedSplit;
  const e2 = total * (1 - expectedSplit);
  const srmChi2 = ((n1 - e1) ** 2) / e1 + ((n2 - e2) ** 2) / e2;
  const srmPValue = 2 * (1 - normalCdf(Math.sqrt(srmChi2)));
  const srmAlert = srmPValue < 0.001;

  return {
    control: { n: n1, conversions: c1, rate: round(p1, 6) },
    variant: { n: n2, conversions: c2, rate: round(p2, 6) },
    absolute_lift: round(diff, 6),
    relative_lift: relLift === null ? null : round(relLift, 4),
    z_score: round(z, 4),
    p_value: round(pValue, 6),
    alpha,
    significant: !srmAlert && pValue < alpha,
    ci: [round(ciLow, 6), round(ciHigh, 6)],
    srm: {
      expected_split: expectedSplit,
      observed_split: round(n1 / total, 4),
      chi2: round(srmChi2, 4),
      p_value: round(srmPValue, 6),
      alert: srmAlert,
    },
    verdict: srmAlert
      ? "INVALID_SRM: 流量分配显著偏离预期（SRM p < 0.001），实验结果不可信，需先排查分流代码"
      : pValue < alpha
        ? diff > 0
          ? "SIGNIFICANT_WIN: 实验组显著优于对照组"
          : "SIGNIFICANT_LOSS: 实验组显著劣于对照组"
        : "INCONCLUSIVE: 未达统计显著性，禁止提前下结论",
  };
}

/** Required sample size per variant for a two-proportion A/B test. */
export function calcMdeSampleSize({ baseline, mde, alpha = 0.05, power = 0.8 }) {
  if (!Number.isFinite(baseline) || !(baseline > 0 && baseline < 1)) {
    throw new Error("baseline must be a finite number in (0, 1) (e.g. 0.05 for 5%)");
  }
  if (!Number.isFinite(mde) || !(mde > 0)) {
    throw new Error("mde (relative lift, e.g. 0.1 for +10%) must be a finite number > 0");
  }
  if (!Number.isFinite(alpha) || !(alpha > 0 && alpha < 1) || !Number.isFinite(power) || !(power > 0 && power < 1)) {
    throw new Error("alpha and power must be finite numbers in (0, 1)");
  }

  const p1 = baseline;
  const p2 = Math.min(0.999999, baseline * (1 + mde));
  const delta = Math.abs(p2 - p1);
  const pBar = (p1 + p2) / 2;
  const zAlpha = normalInv(1 - alpha / 2);
  const zBeta = normalInv(power);

  const nPerVariant = Math.ceil(
    ((zAlpha * Math.sqrt(2 * pBar * (1 - pBar)) +
      zBeta * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) /
      delta) **
      2
  );

  return {
    baseline: round(p1, 6),
    target_rate: round(p2, 6),
    relative_mde: round(mde, 4),
    absolute_mde: round(delta, 6),
    alpha,
    power,
    sample_per_variant: nPerVariant,
    total_sample_two_arm: nPerVariant * 2,
  };
}

/** E-commerce unit economics, contribution margin, break-even ROAS & craft-aux guardrail. */
export function calcUnitEconomics({
  price,
  cogs,
  shipping = 0,
  platformPct = 0,
  paymentPct = 0,
  returnPct = 0,
  taxPct = 0,
  auxCost = 0,
  targetMarginPct = 0,
}) {
  if (!Number.isFinite(price) || !(price > 0)) throw new Error("price must be a finite number > 0");
  if (!Number.isFinite(cogs) || cogs < 0) throw new Error("cogs must be a finite number >= 0");
  if (!Number.isFinite(shipping) || shipping < 0 || !Number.isFinite(auxCost) || auxCost < 0) {
    throw new Error("shipping and auxCost must be finite numbers >= 0");
  }
  if (!Number.isFinite(returnPct) || returnPct < 0 || returnPct >= 100) {
    throw new Error("returnPct must be a finite number in [0, 100)");
  }
  for (const [label, val] of [
    ["platformPct", platformPct],
    ["paymentPct", paymentPct],
    ["taxPct", taxPct],
    ["targetMarginPct", targetMarginPct],
  ]) {
    if (!Number.isFinite(val) || val < 0 || val >= 100) {
      throw new Error(`${label} must be a finite number in [0, 100)`);
    }
  }

  const effectiveRevenue = price * (1 - returnPct / 100);
  const platformFee = effectiveRevenue * (platformPct / 100);
  const paymentFee = effectiveRevenue * (paymentPct / 100);
  const taxCost = effectiveRevenue * (taxPct / 100);
  // Variable cost incurred on shipped units (non-returned COGS + full outbound shipping/aux)
  const effectiveCogs = cogs * (1 - returnPct / 100);
  const totalVariableCost = effectiveCogs + shipping + auxCost + platformFee + paymentFee + taxCost;

  const grossProfit = effectiveRevenue - effectiveCogs;
  const contributionMargin = effectiveRevenue - totalVariableCost;
  const grossMarginPct = effectiveRevenue > 0 ? (grossProfit / effectiveRevenue) * 100 : 0;
  const contributionMarginPct = effectiveRevenue > 0 ? (contributionMargin / effectiveRevenue) * 100 : 0;

  const breakEvenRoas = contributionMargin > 0 ? price / contributionMargin : null;
  const maxCpaAtTarget =
    contributionMargin > 0
      ? Math.max(0, contributionMargin - effectiveRevenue * (targetMarginPct / 100))
      : 0;
  const targetRoas = maxCpaAtTarget > 0 ? price / maxCpaAtTarget : null;

  return {
    price: round(price, 2),
    effective_revenue_after_returns: round(effectiveRevenue, 2),
    cost_breakdown: {
      effective_cogs: round(effectiveCogs, 2),
      shipping: round(shipping, 2),
      aux_cost: round(auxCost, 2),
      platform_fee: round(platformFee, 2),
      payment_fee: round(paymentFee, 2),
      tax_cost: round(taxCost, 2),
      total_variable_cost: round(totalVariableCost, 2),
    },
    gross_profit: round(grossProfit, 2),
    gross_margin_pct: round(grossMarginPct, 2),
    contribution_margin: round(contributionMargin, 2),
    contribution_margin_pct: round(contributionMarginPct, 2),
    break_even_roas: breakEvenRoas === null ? null : round(breakEvenRoas, 2),
    target_margin_pct: targetMarginPct,
    max_cpa_at_target: round(maxCpaAtTarget, 2),
    target_roas: targetRoas === null ? null : round(targetRoas, 2),
    aux_cost_pct_of_price: round((auxCost / price) * 100, 2),
    profitable_before_ads: contributionMargin > 0,
  };
}

/** Livestream GPM, UV value, CTR, CVR, and ad ROI calculator. */
export function calcLivestreamGpm({ gmv, views, clicks = 0, orders = 0, adSpend = 0 }) {
  if (!Number.isFinite(gmv) || gmv < 0) throw new Error("gmv must be a finite number >= 0");
  if (!Number.isFinite(views) || !(views > 0)) throw new Error("views must be a finite number > 0");
  for (const [label, val] of [
    ["clicks", clicks],
    ["orders", orders],
    ["adSpend", adSpend],
  ]) {
    if (!Number.isFinite(val) || val < 0) throw new Error(`${label} must be a finite number >= 0`);
  }
  const gpm = (gmv / views) * 1000;
  const uvValue = gmv / views;
  const ctrPct = clicks > 0 ? (clicks / views) * 100 : null;
  const clickCvrPct = clicks > 0 && orders > 0 ? (orders / clicks) * 100 : null;
  const viewCvrPct = orders > 0 ? (orders / views) * 100 : null;
  const aov = orders > 0 ? gmv / orders : null;
  const roi = adSpend > 0 ? gmv / adSpend : null;

  return {
    gmv: round(gmv, 2),
    views,
    gpm: round(gpm, 2),
    uv_value: round(uvValue, 4),
    ctr_pct: ctrPct === null ? null : round(ctrPct, 2),
    click_cvr_pct: clickCvrPct === null ? null : round(clickCvrPct, 2),
    view_cvr_pct: viewCvrPct === null ? null : round(viewCvrPct, 2),
    aov: aov === null ? null : round(aov, 2),
    ad_roi: roi === null ? null : round(roi, 2),
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = args[i + 1];
      if (val === undefined || /^--[a-z]/i.test(val)) {
        out[key] = NaN;
      } else {
        const trimmed = val.trim();
        out[key] = trimmed === "" ? NaN : Number(trimmed);
        i++;
      }
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2);
  const f = parseFlags(rest);
  try {
    let result;
    if (cmd === "ab-test") {
      result = calcAbTest({
        n1: f.n1,
        c1: f.c1,
        n2: f.n2,
        c2: f.c2,
        alpha: f.alpha ?? 0.05,
        expectedSplit: f["expected-split"] ?? 0.5,
      });
    } else if (cmd === "mde") {
      result = calcMdeSampleSize({
        baseline: f.baseline,
        mde: f.mde,
        alpha: f.alpha ?? 0.05,
        power: f.power ?? 0.8,
      });
    } else if (cmd === "unit-econ") {
      result = calcUnitEconomics({
        price: f.price,
        cogs: f.cogs,
        shipping: f.shipping ?? 0,
        platformPct: f["platform-pct"] ?? 0,
        paymentPct: f["payment-pct"] ?? 0,
        returnPct: f["return-pct"] ?? 0,
        taxPct: f["tax-pct"] ?? 0,
        auxCost: f["aux-cost"] ?? 0,
        targetMarginPct: f["target-margin-pct"] ?? 0,
      });
    } else if (cmd === "gpm") {
      result = calcLivestreamGpm({
        gmv: f.gmv,
        views: f.views,
        clicks: f.clicks ?? 0,
        orders: f.orders ?? 0,
        adSpend: f["ad-spend"] ?? 0,
      });
    } else {
      process.stderr.write(
        "Usage: calc-marketing.mjs <ab-test|mde|unit-econ|gpm> [flags]\n"
      );
      process.exit(1);
    }
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } catch (err) {
    process.stderr.write(`[calc-marketing] Error: ${err.message}\n`);
    process.exit(1);
  }
}
