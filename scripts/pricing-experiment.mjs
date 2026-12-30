import { readFileSync } from "node:fs";
import { calcAbTest } from "./calc-marketing.mjs";
import { isMain } from "./is-main.mjs";

const named = value => typeof value === "string" && value.trim().length > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;

function summarize(arm, blockers) {
  if (!named(arm?.plan) || !count(arm.n) || !arm.n || !count(arm.buyers) || arm.buyers > arm.n ||
      !count(arm.target) || !arm.target) {
    throw Error("Each plan needs positive n and target, and integer buyers in [0,n]");
  }
  const { plan, n, buyers, target, revenue, refunds, variableCost } = arm;
  if (n < target) blockers.push(plan + " 未达预定样本量");
  if (arm.mature !== true) blockers.push(plan + " 观察窗口未成熟");
  const missing = Object.entries({ revenue, refunds, variableCost })
    .filter(([, value]) => !count(value)).map(([field]) => field);
  if (missing.length) blockers.push(plan + " 缺少有效金额 " + missing.join(", "));
  if (!missing.length && (refunds > revenue || (!buyers && revenue))) {
    throw Error("Check revenue, refunds and buyers for " + plan);
  }
  const net = missing.length ? null : revenue - refunds - variableCost;
  return { plan, n, buyers, target, net, perUnit: net === null ? null : net / n };
}

export function pricingExperiment({ unit, randomized, guardrailsPassed, control, variant }) {
  const blockers = [];
  if (!named(unit) || randomized !== true) blockers.push("需确认随机单位与原始分组");
  if (guardrailsPassed !== true) blockers.push("护栏未通过或未核验");
  const a = summarize(control, blockers);
  const b = summarize(variant, blockers);
  if (a.plan.trim() === b.plan.trim()) throw Error("Use distinct plan labels");
  const { srm, p_value, ci, absolute_lift } = calcAbTest({
    n1: a.n, c1: a.buyers, n2: b.n, c2: b.buyers, expectedSplit: a.target / (a.target + b.target),
  });
  if (srm.alert) blockers.push("分流异常 SRM");
  if (Math.min(a.n, b.n) < 100 || a.buyers + b.buyers < 30) blockers.push("样本不足");
  const deltaPerUnit = blockers.length ? null : b.perUnit - a.perUnit;
  return {
    unit, control: a, variant: b, srm, blockers, deltaPerUnit,
    conversionOnly: blockers.length ? null : { absolute_lift, p_value, ci },
    decision: blockers.length ? "blocked" : deltaPerUnit > 0 && b.net > 0 ? "review" : "hold",
    note: "金额单位为分。仅转化率有统计检验。每人净贡献仅作描述，不能推断利润显著改善或自动调价。",
    executionAuthorized: false,
  };
}

if (isMain(import.meta.url)) {
  try {
    const file = process.argv[2];
    if (!file) throw Error("Usage: node pricing-experiment.mjs experiment.json");
    console.log(JSON.stringify(pricingExperiment(JSON.parse(readFileSync(file, "utf8"))), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

// Per-order cost uses confirmed orders, never leads or anonymous traffic.
export function acquisitionCost(spend, orders, variableCost) {
  if (spend == null || variableCost == null) return null;
  if (!count(spend) || !count(orders) || !count(variableCost) || spend > variableCost)
    throw Error("获客投入须计入变动成本且同币种");
  return orders ? spend / orders : null;
}
