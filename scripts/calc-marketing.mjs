#!/usr/bin/env node
/**
 * calc-marketing.mjs — Zero-dependency deterministic marketing calculator CLI.
 *
 * Replaces error-prone LLM mental math in mc-analytics, mc-retain, mc-selection,
 * mc-product, mc-dtc, and mc-livestream.
 *
 * Subcommands:
 *   ab-test   --n1 <int> --c1 <int> --n2 <int> --c2 <int> [--alpha 0.05] [--expected-split 0.5] [--planned-n-per-group <int>]
 *   mde       --baseline <rate> --mde <relative-lift> [--alpha 0.05] [--power 0.80]
 *   unit-econ --price <num> --cogs <num> [--shipping 0] [--platform-pct 0] [--payment-pct 0]
 *             [--return-pct 0] [--return-shipping 0] [--scrap-pct 0] [--nonrefundable-payment-pct 0]
 *             [--tax-pct 0] [--aux-cost 0] [--target-margin-pct 0]
 *   gpm       --gmv <num> --views <int> [--clicks 0] [--orders 0] [--ad-spend 0]
 *   clv       --model <ecommerce|saas> --margin-pct <num> [--cac 0] [--horizon-months 24]
 *             [--discount-rate-pct 10] [--referral-margin 0]
 *             (ecommerce: --aov <num> --orders-per-year <num> --annual-retention-pct <num> [--cost-to-serve-annual 0])
 *             (saas: --arpu <num> --monthly-churn-pct <num> [--monthly-expansion-pct 0] [--cost-to-serve-monthly 0])
 *
 * Dependencies: none (Node built-in fs/url/path/Math only).
 */

import { realpathSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";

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

/** Wilson 95% interval for independent binary observations. */
export function wilson95(hits, n) {
  if (!Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(hits) || hits < 0 || hits > n)
    throw Error("Expected integer counts with 0 <= hits <= n");
  if (!n) return null;
  const z = normalInv(0.975);
  const p = hits / n;
  const center = (hits + z*z/2) / (n + z*z);
  const radius = z * Math.sqrt(n*p*(1-p) + z*z/4) / (n + z*z);
  return [Math.max(0, center-radius), Math.min(1, center+radius)];
}

/** Two-proportion A/B z-test + 95% CI + Sample Ratio Mismatch (SRM) chi-square check. */
export function calcAbTest({ n1, c1, n2, c2, alpha = 0.05, expectedSplit = 0.5, plannedNPerGroup = null }) {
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

  if (plannedNPerGroup !== null && (!Number.isSafeInteger(plannedNPerGroup) || plannedNPerGroup < 1)) {
    throw new Error("plannedNPerGroup must be a positive integer");
  }
  const planReached = plannedNPerGroup === null ? null : Math.min(n1, n2) >= plannedNPerGroup;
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
  const lowSample = Math.min(n1, n2) < 100 || c1 + c2 < 30;
  const significant = !srmAlert && planReached !== false && !lowSample && pValue < alpha;

  let verdict;
  if (srmAlert) verdict = "INVALID_SRM: 流量分配显著偏离预期（SRM p < 0.001），实验结果不可信，需先排查分流代码";
  else if (planReached === false) verdict = "INCONCLUSIVE: 尚未达到每组计划样本量，请按预设方案完成实验";
  else if (lowSample) verdict = "INCONCLUSIVE: 样本不足，每组至少需要 100 个样本，两组合计至少需要 30 次转化";
  else if (!significant) verdict = "INCONCLUSIVE: 未达统计显著性，禁止提前下结论";
  else verdict = diff > 0 ? "SIGNIFICANT_WIN: 实验组显著优于对照组" : "SIGNIFICANT_LOSS: 实验组显著劣于对照组";

  return {
    control: { n: n1, conversions: c1, rate: round(p1, 6) },
    variant: { n: n2, conversions: c2, rate: round(p2, 6) },
    absolute_lift: round(diff, 6),
    relative_lift: relLift === null ? null : round(relLift, 4),
    z_score: round(z, 4),
    p_value: round(pValue, 6),
    alpha,
    significant,
    planned_n_per_group: plannedNPerGroup,
    plan_reached: planReached,
    ...(planReached === null ? { warning: "未提供计划样本量，无法排除反复查看结果导致的误报" } : {}),
    ci: [round(ciLow, 6), round(ciHigh, 6)],
    srm: {
      expected_split: expectedSplit,
      observed_split: round(n1 / total, 4),
      chi2: round(srmChi2, 4),
      p_value: round(srmPValue, 6),
      alert: srmAlert,
    },
    verdict,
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
  const p2 = baseline * (1 + mde);
  if (p2 >= 1 || p2 <= p1) throw Error("Infeasible target: expected baseline < target rate < 1");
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

  if (nPerVariant < 1 || !Number.isSafeInteger(2 * nPerVariant)) {
    throw Error("Required sample is outside the supported integer range");
  }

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
  returnShipping = 0,
  scrapPct = 0,
  nonrefundablePaymentPct = 0,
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

  if (!Number.isFinite(returnShipping) || returnShipping < 0) throw new Error("returnShipping must be >= 0");
  for (const [label, val] of [["scrapPct", scrapPct], ["nonrefundablePaymentPct", nonrefundablePaymentPct]]) {
    if (!Number.isFinite(val) || val < 0 || val > 100) throw new Error(`${label} must be in [0, 100]`);
  }
  const returnRate = returnPct / 100;
  const effectiveRevenue = price * (1 - returnRate);
  const reverseShipping = returnShipping * returnRate;
  const platformFee = effectiveRevenue * (platformPct / 100);
  const paymentFee = (effectiveRevenue + price * returnRate * (nonrefundablePaymentPct / 100)) * (paymentPct / 100);
  const taxCost = effectiveRevenue * (taxPct / 100);
  // Only the resellable share of returned stock recovers its cost.
  const effectiveCogs = cogs * (1 - returnRate + returnRate * (scrapPct / 100));
  const totalVariableCost = effectiveCogs + shipping + reverseShipping + auxCost + platformFee + paymentFee + taxCost;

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
      return_shipping: round(reverseShipping, 2),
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
    net_break_even_roas: contributionMargin > 0 ? round(effectiveRevenue / contributionMargin, 2) : null,
    break_even_roas: breakEvenRoas === null ? null : round(breakEvenRoas, 2),
    target_margin_pct: targetMarginPct,
    max_cpa_at_target: round(maxCpaAtTarget, 2),
    target_roas: targetRoas === null ? null : round(targetRoas, 2),
    net_target_roas: maxCpaAtTarget > 0 ? round(effectiveRevenue / maxCpaAtTarget, 2) : null,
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

function simulateClvSeries({
  model,
  marginPct,
  horizonMonths,
  discountRatePct,
  aov,
  ordersPerYear,
  annualRetentionPct,
  costToServeAnnual,
  arpu,
  monthlyChurnPct,
  monthlyExpansionPct,
  costToServeMonthly,
  cac,
}) {
  const marginRate = marginPct / 100;
  const discountRate = discountRatePct / 100;
  let revenueUndiscounted = 0;
  let cmUndiscounted = 0;
  let cmNpv = 0;
  let paybackMonths = cac === 0 ? 0 : null;

  // In ecommerce, an acquired customer places 1 immediate first order at t=0;
  // any remaining Year-1 orders (ordersPerYear - 1) occur across months 1..12.
  if (model === "ecommerce") {
    const year1Orders = Math.max(1, ordersPerYear);
    const firstOrderCost = costToServeAnnual / year1Orders;
    const firstOrderCm = aov * marginRate - firstOrderCost;
    revenueUndiscounted += aov;
    cmUndiscounted += firstOrderCm;
    cmNpv += firstOrderCm;
    if (cac > 0 && cmUndiscounted >= cac) paybackMonths = 0;
  }

  for (let m = 0; m < horizonMonths; m++) {
    let monthRev = 0;
    let monthCostToServe = 0;
    if (model === "ecommerce") {
      const yearIdx = Math.floor(m / 12);
      const r = annualRetentionPct / 100;
      if (yearIdx === 0) {
        const year1Orders = Math.max(1, ordersPerYear);
        const firstOrderCost = costToServeAnnual / year1Orders;
        monthRev = (aov * Math.max(0, ordersPerYear - 1)) / 12;
        monthCostToServe = (costToServeAnnual - firstOrderCost) / 12;
      } else {
        const survival = Math.pow(r, yearIdx);
        monthRev = ((aov * ordersPerYear) / 12) * survival;
        monthCostToServe = (costToServeAnnual / 12) * survival;
      }
    } else {
      const churn = monthlyChurnPct / 100;
      const expansion = monthlyExpansionPct / 100;
      const netFactor = Math.max(0, 1 - churn + expansion);
      const revFactor = Math.pow(netFactor, m);
      const logoSurvival = Math.pow(1 - churn, m);
      monthRev = arpu * revFactor;
      monthCostToServe = costToServeMonthly * logoSurvival;
    }

    const monthCm = monthRev * marginRate - monthCostToServe;
    const prevCm = cmUndiscounted;
    revenueUndiscounted += monthRev;
    cmUndiscounted += monthCm;
    cmNpv += monthCm / Math.pow(1 + discountRate, m / 12);

    if (cac > 0 && paybackMonths === null && cmUndiscounted >= cac && monthCm > 0) {
      const frac = (cac - prevCm) / monthCm;
      paybackMonths = m + Math.max(0, Math.min(1, frac));
    }
  }

  return { revenueUndiscounted, cmUndiscounted, cmNpv, paybackMonths };
}

/**
 * Contribution-margin CLV calculator over a finite operating horizon (12/24/36m)
 * with NPV discounting, CAC payback period, dual health guardrails, and +10%
 * lever sensitivity ranking. Supports both e-commerce repeat and SaaS/NRR models.
 */
export function calcClv({
  model = "ecommerce",
  marginPct,
  cac = 0,
  horizonMonths = 24,
  discountRatePct = 10,
  referralMarginValue = 0,
  // ecommerce
  aov,
  ordersPerYear,
  annualRetentionPct,
  costToServeAnnual = 0,
  // saas
  arpu,
  monthlyChurnPct,
  monthlyExpansionPct = 0,
  costToServeMonthly = 0,
}) {
  if (model !== "ecommerce" && model !== "saas") {
    throw new Error(`model must be "ecommerce" or "saas", got "${model}"`);
  }
  if (!Number.isFinite(marginPct) || !(marginPct > 0 && marginPct <= 100)) {
    throw new Error("marginPct must be a finite number in (0, 100]");
  }
  if (!Number.isInteger(horizonMonths) || horizonMonths < 1 || horizonMonths > 120) {
    throw new Error("horizonMonths must be an integer in [1, 120]");
  }
  for (const [label, val] of [
    ["cac", cac],
    ["referralMarginValue", referralMarginValue],
  ]) {
    if (!Number.isFinite(val) || val < 0) throw new Error(`${label} must be a finite number >= 0`);
  }
  if (!Number.isFinite(discountRatePct) || discountRatePct < 0 || discountRatePct >= 100) {
    throw new Error("discountRatePct must be a finite number in [0, 100)");
  }

  if (model === "ecommerce") {
    if (!Number.isFinite(aov) || !(aov > 0)) throw new Error("aov must be a finite number > 0");
    if (!Number.isFinite(ordersPerYear) || !(ordersPerYear > 0)) {
      throw new Error("ordersPerYear must be a finite number > 0");
    }
    if (!Number.isFinite(annualRetentionPct) || annualRetentionPct < 0 || annualRetentionPct >= 100) {
      throw new Error("annualRetentionPct must be a finite number in [0, 100)");
    }
    if (!Number.isFinite(costToServeAnnual) || costToServeAnnual < 0) {
      throw new Error("costToServeAnnual must be a finite number >= 0");
    }
  } else {
    if (!Number.isFinite(arpu) || !(arpu > 0)) throw new Error("arpu must be a finite number > 0");
    if (!Number.isFinite(monthlyChurnPct) || monthlyChurnPct < 0 || monthlyChurnPct >= 100) {
      throw new Error("monthlyChurnPct must be a finite number in [0, 100)");
    }
    if (!Number.isFinite(monthlyExpansionPct) || monthlyExpansionPct < 0 || monthlyExpansionPct >= 100) {
      throw new Error("monthlyExpansionPct must be a finite number in [0, 100)");
    }
    if (!Number.isFinite(costToServeMonthly) || costToServeMonthly < 0) {
      throw new Error("costToServeMonthly must be a finite number >= 0");
    }
  }

  const baseArgs = {
    model,
    marginPct,
    horizonMonths,
    discountRatePct,
    aov,
    ordersPerYear,
    annualRetentionPct,
    costToServeAnnual,
    arpu,
    monthlyChurnPct,
    monthlyExpansionPct,
    costToServeMonthly,
    cac,
  };
  const base = simulateClvSeries(baseArgs);
  // First order occurs at t=0; allocate at most 1 year of service cost to order #1.
  const firstOrderMargin = model === "ecommerce" ? aov * (marginPct / 100) - costToServeAnnual / Math.max(1, ordersPerYear) : null;
  const firstOrderPayback = firstOrderMargin === null || cac === 0 ? null : firstOrderMargin >= cac;
  if (firstOrderPayback) base.paybackMonths = 0;
  const totalWithReferralNpv = base.cmNpv + referralMarginValue;
  const ltvCacRatio = cac > 0 ? base.cmNpv / cac : null;
  const maxCacAt3x = Math.max(0, base.cmNpv / 3);
  const paybackTargetMonths = model === "saas" ? 12 : 6;
  const annualizedNrrPct =
    model === "saas"
      ? Math.pow(Math.max(0, 1 - monthlyChurnPct / 100 + monthlyExpansionPct / 100), 12) * 100
      : null;

  const leverCandidates =
    model === "ecommerce"
      ? [
          {
            lever: "margin_pct (+10% rel)",
            patch: { marginPct: Math.min(100, marginPct * 1.1) },
            tested_value: round(Math.min(100, marginPct * 1.1), 2),
          },
          {
            lever: "aov (+10% rel)",
            patch: { aov: aov * 1.1 },
            tested_value: round(aov * 1.1, 2),
          },
          {
            lever: "orders_per_year (+10% rel)",
            patch: { ordersPerYear: ordersPerYear * 1.1 },
            tested_value: round(ordersPerYear * 1.1, 2),
          },
          ...(annualRetentionPct > 0
            ? [
                {
                  lever: "annual_retention_pct (+10% rel)",
                  patch: { annualRetentionPct: Math.min(99, annualRetentionPct * 1.1) },
                  tested_value: round(Math.min(99, annualRetentionPct * 1.1), 2),
                },
              ]
            : []),
        ]
      : [
          {
            lever: "margin_pct (+10% rel)",
            patch: { marginPct: Math.min(100, marginPct * 1.1) },
            tested_value: round(Math.min(100, marginPct * 1.1), 2),
          },
          {
            lever: "arpu (+10% rel)",
            patch: { arpu: arpu * 1.1 },
            tested_value: round(arpu * 1.1, 2),
          },
          ...(monthlyChurnPct > 0
            ? [
                {
                  lever: "monthly_churn_pct (-10% rel)",
                  patch: { monthlyChurnPct: monthlyChurnPct * 0.9 },
                  tested_value: round(monthlyChurnPct * 0.9, 2),
                },
              ]
            : []),
          ...(monthlyExpansionPct > 0
            ? [
                {
                  lever: "monthly_expansion_pct (+10% rel)",
                  patch: { monthlyExpansionPct: Math.min(99, monthlyExpansionPct * 1.1) },
                  tested_value: round(Math.min(99, monthlyExpansionPct * 1.1), 2),
                },
              ]
            : []),
        ];

  const sensitivity_plus_10pct = leverCandidates
    .map((item) => {
      const sim = simulateClvSeries({ ...baseArgs, ...item.patch });
      const delta = sim.cmNpv - base.cmNpv;
      const liftPct = base.cmNpv > 0 ? (delta / base.cmNpv) * 100 : null;
      return {
        lever: item.lever,
        tested_value: item.tested_value,
        new_clv_npv: round(sim.cmNpv, 2),
        delta_clv_npv: round(delta, 2),
        clv_lift_pct: liftPct === null ? null : round(liftPct, 2),
      };
    })
    .sort((a, b) => (b.delta_clv_npv ?? -Infinity) - (a.delta_clv_npv ?? -Infinity));

  const topLevers = sensitivity_plus_10pct
    .filter(item => item.delta_clv_npv === sensitivity_plus_10pct[0].delta_clv_npv)
    .map(item => item.lever);
  const ratioOk = ltvCacRatio === null ? null : ltvCacRatio >= 3;
  const paybackOk =
    cac === 0 ? null : base.paybackMonths !== null && base.paybackMonths <= paybackTargetMonths;
  let verdict = "NO_CAC_PROVIDED: 已输出贡献毛利口径 CLV，补入 --cac 可校验 LTV:CAC 与回本双门禁";
  if (cac > 0) {
    if (base.cmNpv <= 0) {
      verdict = "NEGATIVE_UNIT_ECON: 贡献毛利 CLV ≤ 0，禁止扩量买量，先修毛利或服务成本";
    } else if (firstOrderPayback && !ratioOk) {
      verdict = "FIRST_ORDER_PAYBACK: 首单已回本，毛利 LTV:CAC 仍低于 3，可小步验证放量并核对实际回款和复购";
    } else if (ratioOk && paybackOk) {
      verdict = `HEALTHY_SCALE: 毛利 LTV:CAC ≥ 3 且 ${round(base.paybackMonths, 1)} 月内回本（≤${paybackTargetMonths}月），具备扩量条件`;
    } else if (!ratioOk && !paybackOk) {
      const pbDesc = base.paybackMonths === null ? `${horizonMonths} 月视窗内无法回本` : `回本超 ${paybackTargetMonths} 月`;
      verdict = `UNHEALTHY_BOTH: 毛利 LTV:CAC < 3 且${pbDesc}，严禁放量，优先优化高弹性杠杆`;
    } else if (!paybackOk) {
      const pbDesc = base.paybackMonths === null ? `${horizonMonths} 月视窗内无法回本` : `回本周期超 ${paybackTargetMonths} 月`;
      verdict = `CASHFLOW_RISK: 毛利 LTV:CAC 达标但${pbDesc}，警惕营运现金流断裂`;
    } else {
      verdict = "MARGIN_THIN: 回本较快但毛利 LTV:CAC < 3，抗波动空间偏薄，需压低 CAC 或提复购毛利";
    }
  }

  return {
    model,
    horizon_months: horizonMonths,
    discount_rate_pct: discountRatePct,
    revenue_ltv_undiscounted: round(base.revenueUndiscounted, 2),
    clv_contribution_margin_undiscounted: round(base.cmUndiscounted, 2),
    clv_contribution_margin_npv: round(base.cmNpv, 2),
    clv_total_with_referral_npv: round(totalWithReferralNpv, 2),
    cac: round(cac, 2),
    ltv_cac_ratio: ltvCacRatio === null ? null : round(ltvCacRatio, 2),
    max_cac_at_3x: round(maxCacAt3x, 2),
    first_order_margin: firstOrderMargin === null ? null : round(firstOrderMargin, 2),
    first_order_payback: firstOrderPayback,
    payback_months: base.paybackMonths === null ? null : round(base.paybackMonths, 1),
    pays_back_within_horizon: cac === 0 ? null : base.paybackMonths !== null,
    annualized_nrr_pct: annualizedNrrPct === null ? null : round(annualizedNrrPct, 2),
    guardrails: {
      basis: "contribution_margin_npv",
      min_ltv_cac: 3,
      max_payback_months: paybackTargetMonths,
      ratio_ok: ratioOk,
      payback_ok: paybackOk,
      verdict,
    },
    top_levers: topLevers,
    ...(topLevers.length > 1 ? { sensitivity_note: "多个杠杆的贡献增量并列，请按实施成本和可行性选择" } : {}),
    sensitivity_plus_10pct,
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

const STRING_FLAGS = new Set(["model"]);

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = args[i + 1];
      if (val === undefined || /^--[a-z]/i.test(val)) {
        out[key] = STRING_FLAGS.has(key) ? "" : NaN;
      } else {
        const trimmed = val.trim();
        out[key] = STRING_FLAGS.has(key) ? trimmed : trimmed === "" ? NaN : Number(trimmed);
        i++;
      }
    }
  }
  return out;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]));
  } catch {
    return fileURLToPath(import.meta.url) === resolve(process.argv[1]);
  }
}

if (isMainModule()) {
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
        plannedNPerGroup: f["planned-n-per-group"],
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
        returnShipping: f["return-shipping"],
        scrapPct: f["scrap-pct"],
        nonrefundablePaymentPct: f["nonrefundable-payment-pct"],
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
    } else if (cmd === "clv") {
      result = calcClv({
        model: f.model ?? (f.arpu !== undefined ? "saas" : "ecommerce"),
        marginPct: f["margin-pct"],
        cac: f.cac ?? 0,
        horizonMonths: f["horizon-months"] ?? 24,
        discountRatePct: f["discount-rate-pct"] ?? 10,
        referralMarginValue: f["referral-margin"] ?? 0,
        aov: f.aov,
        ordersPerYear: f["orders-per-year"],
        annualRetentionPct: f["annual-retention-pct"],
        costToServeAnnual: f["cost-to-serve-annual"] ?? 0,
        arpu: f.arpu,
        monthlyChurnPct: f["monthly-churn-pct"],
        monthlyExpansionPct: f["monthly-expansion-pct"] ?? 0,
        costToServeMonthly: f["cost-to-serve-monthly"] ?? 0,
      });
    } else {
      process.stderr.write(
        "Usage: calc-marketing.mjs <ab-test|mde|unit-econ|gpm|clv> [flags]\n"
      );
      process.exit(1);
    }
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } catch (err) {
    process.stderr.write(`[calc-marketing] Error: ${err.message}\n`);
    process.exit(1);
  }
}
