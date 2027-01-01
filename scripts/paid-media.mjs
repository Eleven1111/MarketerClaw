#!/usr/bin/env node
import { parseArgs } from "node:util";
import { isMain } from "./is-main.mjs";

const comparison = ["spend", "orders", "next-spend", "next-orders"];
const options = ["price", "contribution", "profit", ...comparison, "zero-visitors", "audience", "holdout"];

// Amounts are per first order, net of returns and variable costs, before ads.
export function paidMedia(input) {
  const { price, contribution, profit, audience, holdout } = input;
  const maxCac = contribution - profit;
  if (![price, contribution, profit, maxCac].every(Number.isFinite) ||
      price <= 0 || contribution > price || profit < 0) throw Error("需要正净售价、广告前贡献和非负目标利润");
  const result = {
    maxCac: Math.max(0, maxCac),
    breakEvenRoas: contribution > 0 ? price / contribution : null,
    testSpendReference: maxCac > 0 ? 3 * maxCac : null,
    note: maxCac > 0 ? "三倍获客成本仅为试投参考，前后比较不能证明增量。" : "无可用获客预算，先调整单位经济。",
  };
  if (comparison.some(key => key in input)) {
    const [spend, orders, nextSpend, nextOrders] = comparison.map(key => input[key]);
    if (![spend, nextSpend].every(Number.isFinite) || spend < 0 || nextSpend <= spend ||
        ![orders, nextOrders].every(n => Number.isSafeInteger(n) && n >= 0))
      throw Error("请提供两档非负花费和整数订单量，第二档花费须更高");
    const cost = nextSpend - spend;
    const added = nextOrders - orders;
    result.marginalCac = added > 0 ? cost / added : null;
    result.incrementalNet = added * contribution - cost;
    result.withinTarget = added > 0 && result.marginalCac <= maxCac;
  }
  if ("zero-visitors" in input) {
    const n = input["zero-visitors"];
    if (!Number.isSafeInteger(n) || n <= 0) throw Error("零成交访客数应为正整数");
    result.zeroConversionUpper95 = -Math.expm1(Math.log(0.05) / n);
  }
  if ("audience" in input || "holdout" in input) {
    const control = Math.round(audience * holdout);
    if (!Number.isSafeInteger(audience) || !Number.isFinite(holdout) || control < 1 || control >= audience)
      throw Error("总人数和留出比例应使两组至少各有一人");
    result.allocation = { control, exposed: audience - control };
  }
  if (Object.values(result).some(v => typeof v === "number" && !Number.isFinite(v))) throw Error("金额超出范围");
  return result;
}

if (isMain(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: Object.fromEntries(options.map(k => [k, {type:"string"}])) });
    const input = Object.fromEntries(Object.entries(values).map(([k,v]) => [k, v.trim() ? Number(v) : NaN]));
    console.log(JSON.stringify(paidMedia(input), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
