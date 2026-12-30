#!/usr/bin/env node
import { lstatSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sourceKey } from "./research.mjs";
import { percentile } from "./analyze-csv.mjs";
import { acquisitionCost, pricingExperiment } from "./pricing-experiment.mjs";
import { reconcileOrders } from "./reconcile-orders.mjs";
import { productionPack } from "./video-production.mjs";
import { isMain } from "./is-main.mjs";

const text = s => typeof s === "string" && s.trim().length > 0;
const count = n => Number.isSafeInteger(n) && n >= 0;
const hasId = (line, key) => new RegExp("(?<![\\w-])" + key + "(?![\\w-])").test(line);
const id = s => text(s) && /^[A-Za-z][\w-]*$/.test(s);
function requireThat(ok, message) {
  if (!ok) throw Error(message);
}
function fields(row, names) {
  for (const key of names.split(" ")) requireThat(text(row?.[key]), (row?.id ?? "记录") + " 缺少 " + key);
}
function local(dir, file) {
  const path = join(dir, file);
  requireThat(!lstatSync(dirname(dir)).isSymbolicLink() && !lstatSync(dir).isSymbolicLink() &&
    lstatSync(path).isFile(), "拒绝链接或异常文件 " + file);
  return readFileSync(path, "utf8");
}
function readJSON(raw) {
  try { return JSON.parse(raw); } catch { throw Error("JSON 格式错误"); }
}
const shortHosts = new Set(["v.douyin.com","vm.tiktok.com","vt.tiktok.com","xhslink.com","b23.tv"]);
export function isShortLink(input) {
  return /^https?:\/\//i.test(input) && URL.canParse(input) && shortHosts.has(new URL(input).hostname);
}
export function shortLinkWarnings(samples) {
  return samples.filter(s=>isShortLink(s.source)).map(s=>s.id+" 短链接未展开，需核对原始链接后去重");
}
export function locator(input) {
  if (/^https?:\/\//i.test(input)) {
    const url = new URL(sourceKey(input));
    requireThat(!url.username && !url.password, "链接不得包含凭据");
    const host = url.hostname.replace(/^(www|m)\./, "");
    const share = host === "iesdouyin.com" && url.pathname.match(/^\/share\/video\/(\d+)/);
    if (share) return "douyin.com:" + share[1];
    if (host === "channels.weixin.qq.com") {
      const key = url.searchParams.get("oid") || url.searchParams.get("exportId");
      if (key) return "weixin-channels:" + key;
    }
    const routes = {
      "douyin.com": /^\/video\/(\d+)/, "tiktok.com": /^\/@[^/]+\/video\/(\d+)/,
      "instagram.com": /^\/(?:reels?|p)\/([\w-]+)/, "facebook.com": /^\/reel\/(\d+)/,
      "xiaohongshu.com": /^\/(?:explore|discovery\/item)\/(\w+)/,
    };
    const post = routes[host]?.exec(url.pathname)?.[1];
    if (post) return host + ":" + post;
    if (host === "bilibili.com" && /^\/video\/(BV\w+|av\d+)\/?$/.test(url.pathname))
      return host + ":" + url.pathname.split("/")[2] + ":" + (url.searchParams.get("p") || "1");
    if (/^(?:www\.|m\.)?youtube\.com$|^youtu\.be$/.test(url.hostname)) {
      const key = url.hostname === "youtu.be" ? url.pathname.replace(/^\/+|\/+$/g, "") :
        url.pathname.match(/^\/shorts\/([^/]+)/)?.[1] ?? url.searchParams.get("v");
      if (key) return "youtube:" + key;
    }
    for (const key of ["igsh", "igshid", "xsec_token", "share_app_id", "si", "spm_id_from", "vd_source",
      "xsec_source", "tt_from", "u_code", "is_from_webapp", "sender_device", "feature", "share_source"]) url.searchParams.delete(key);
    return url.href.replace(/\/(?=\?|$)/, "");
  }
  requireThat(/^sha256:[a-f0-9]{64}$/.test(input), "需原始 URL 或本地文件 sha256");
  return input;
}

export function checkSample(s) {
  fields(s, "source platform collected access traffic type audience stage");
  requireThat(["public", "authorized", "unavailable"].includes(s.access) &&
    ["paid", "organic", "unknown"].includes(s.traffic), s.id + " 权限或流量状态错误");
  for (const key of ["author", "category", "region", "language", "published"]) {
    requireThat(s[key] === null || text(s[key]), s.id + " 缺少 " + key);
  }
  requireThat(Number.isFinite(Date.parse(s.collected)) && (s.published === null ||
    Date.parse(s.published) <= Date.parse(s.collected)), s.id + " 日期错误");
  requireThat(s.duration === null || Number.isFinite(s.duration) && s.duration > 0, s.id + " 时长错误");
  requireThat(Array.isArray(s.shots) && (s.access !== "unavailable" || !s.shots.length), s.id + " 无权观看不能写观察");
  if (s.shots.length) fields(s, "viewedBy");
  if (s.access === "unavailable") requireThat(!s.viewedBy, s.id + " 无权观看");
  requireThat(s.tiers === undefined && s.ratio === undefined, s.id + " 分层与倍数由校验器生成");
  if (s.source.startsWith("sha256:") && s.shots.length) requireThat(s.access === "authorized", s.id + " 本地素材缺授权");
  let last = -1;
  for (const shot of s.shots) {
    fields(shot, "action words product proof sound cta");
    requireThat(Number.isFinite(shot.start) && Number.isFinite(shot.end) && shot.start >= 0 &&
      shot.start > last && shot.end > shot.start && shot.end <= s.duration, s.id + " 时间码错误");
    last = shot.start;
  }
  for (const key of ["impressions", "views", "likes", "comments", "shares"]) {
    const value = s.metrics?.[key];
    requireThat(value === null || count(value), s.id + " 无效指标 " + key);
    if (value !== null) fields(s, "metricSource");
  }
}

// Only compare observations from a declared cohort. No universal breakout cutoff.
function evidence(s, samples, policy, analytics) {
  const peers = s.peers ?? [];
  requireThat(Array.isArray(peers) && new Set(peers).size === peers.length &&
    peers.every(k => k !== s.id && samples.has(k)), s.id + " 无效基线引用");
  const rows = peers.map(k => samples.get(k));
  const metric = policy.metric ?? "views";
  requireThat(["views","impressions","likes","comments","shares"].includes(metric), "无效比较指标");
  const age = x => Date.parse(x.collected) - Date.parse(x.published);
  const comparable = rows.length > 0 && rows.every(x =>
    ["platform", "author", "category", "type", "traffic", "definition"].every(k => text(s[k]) && x[k] === s[k]) &&
    s.traffic !== "unknown" && s.published !== null && x.published !== null && count(x.metrics[metric]) && count(s.metrics[metric]) &&
    Math.abs(Date.parse(x.published) - Date.parse(s.published)) <= policy.days * 86400000 &&
    Math.abs(age(x) - age(s)) <= policy.hours * 3600000);
  const median = comparable ? percentile(rows.map(x => x.metrics[metric]).sort((a,b) => a-b), 0.5) : null;
  const ratio = median > 0 && rows.length >= policy.min ? s.metrics[metric] / median : null;
  const tiers = [];
  let salesNet = null;
  if (s.reachReview != null) {
    requireThat(ratio >= (policy.minRatio ?? 1.5) && text(s.reachReview) && text(policy.standard), s.id + " 未确认相对表现");
    tiers.push("传播");
  }
  if (s.sales != null) {
    const a = s.sales;
    fields(a, "source attribution currency");
    requireThat(a.authorized === true && a.actual === true && a.matched === true && a.mature === true &&
      /^[A-Z]{3}$/.test(a.currency) && count(a.orders) && a.orders > 0 && count(a.revenue) && a.revenue > 0 && count(a.refunds) &&
      a.refunds <= a.revenue && count(a.cost) && analytics.split("\n").some(line => hasId(line, s.id) && line.includes(a.source)),
      s.id + " 成交缺授权、金额或对账依据");
    salesNet = a.revenue - a.refunds - a.cost;
    tiers.push(salesNet > 0 ? "成交记录" : "亏损成交记录");
  }
  return { id: s.id, salesNet, metric, n: rows.length, median, ratio, relative: ratio === null ? "未确认相对表现" : "可比较",
    tiers: tiers.length ? tiers : ["仅参考或未知"] };
}

export function videoResearch(data, directory) {
  const { samples, cards, variants, policy, plan } = data;
  requireThat(Array.isArray(samples) && Array.isArray(cards) && Array.isArray(variants), "需要 samples/cards/variants");
  fields(policy, "standard");
  requireThat(policy.minRatio === undefined || Number.isFinite(policy.minRatio) && policy.minRatio > 1, "minRatio 必须为大于 1 的有限数");
  requireThat(plan?.maxCostPerOrder === undefined || count(plan.maxCostPerOrder) && plan.maxCostPerOrder > 0,
    "单笔获客成本上限须为正安全整数");
  requireThat(count(policy.min) && policy.min > 0 && count(policy.days) && count(policy.hours), "缺基线标准");
  requireThat(["views","impressions","likes","comments","shares"].includes(policy.metric ?? "views"),"无效比较指标");
  if (plan) requireThat(["first","all"].includes(plan.orderScope ?? "first") &&
    (!plan.currency || /^[A-Z]{3}$/.test(plan.currency)), "无效订单范围或币种");
  const ids = new Set(), sources = new Map(), unique = new Map();
  function register(row) {
    requireThat(id(row?.id) && !ids.has(row.id), "无效或重复 ID " + row?.id);
    ids.add(row.id);
  }
  for (const s of samples) {
    checkSample(s);
    const key = locator(s.source);
    if (sources.has(key)) {
      const original = sources.get(key);
      requireThat(isDeepStrictEqual({ ...s, source: original.source }, original), "同源冲突，请合并至 " + original.id);
      continue;
    }
    register(s);
    sources.set(key, s);
    unique.set(s.id, s);
  }
  const needsAnalytics = plan || samples.some(s => s.sales != null);
  if (needsAnalytics || variants.length) requireThat(directory, "缺战役目录");
  const analytics = needsAnalytics ? local(directory, "analytics.md") : "";
  const report = [...unique.values()].map(s => evidence(s, unique, policy, analytics));
  const mechanisms = new Set();
  const observations = new Set();
  for (const card of cards) {
    register(card);
    fields(card, "target hypothesis proof alternatives uncertainty test");
    fields(card.transfer, "mechanism exclude condition failure original");
    const { sample, start } = card.observation ?? {};
    requireThat(unique.get(sample)?.shots.some(x => x.start === start), card.id + " 未引用已观看时间点");
    requireThat(card.counter === null ? text(card.gap) : card.counter !== sample &&
      unique.get(card.counter)?.shots.length, card.id + " 缺反例或说明");
    requireThat(["observed", "inferred"].includes(card.evidence_level), "实测需另由 analytics 复核");
    const identity=JSON.stringify([sample,start,card.hypothesis.trim()]);
    requireThat(!observations.has(identity),card.id+" 重复分析同一观察");
    observations.add(identity);
    mechanisms.add(card.id);
  }
  if (![...unique.values()].some(s => s.shots.length)) {
    fields(data, "gap");
    requireThat(!cards.length && !variants.length && !plan, "缺原片，只能报告缺口");
  } else requireThat(cards.length, "缺机制卡");
  if (variants.length || plan) {
    requireThat(variants.length >= 2 && variants.length <= 3 && plan, "需 2–3 个方案和对照计划");
    const brief = local(directory, "brief.md");
    const insight = local(directory, "insight.md");
    const monitor = local(directory, data.monitor === "compete.md" ? "compete.md" : "monitor.md");
    const reasons = new Set();
    for (const v of variants) {
      register(v);
      fields(v, "reason fact");
      requireThat(mechanisms.has(v.card) && brief.includes(v.fact) && insight.includes(v.reason) &&
        !reasons.has(v.reason.trim()), v.id + " 机制、简报或购买理由引用错误");
      reasons.add(v.reason.trim());
    }
    for (const s of unique.values()) requireThat(monitor.includes(s.source), s.id + " 缺监控来源");
    register(plan);
    fields(plan, "control platform unit denominator attribution window controls stop guardrails");
    requireThat(variants.some(v => v.id === plan.challenger) && id(plan.control) && !ids.has(plan.control) && ["paid","organic","recommended"].includes(plan.traffic) &&
      ["buyers","netPerUnit","orders","costPerOrder"].includes(plan.primary) && count(plan.target) && plan.target > 0 &&
      [plan.id, plan.control, ...variants.map(v => v.id), String(plan.target)].every(x => hasId(analytics, x)),
      "对照计划与 analytics.md 不一致");
  }
  const issues = data.productions ? productionPack(data).issues : [];
  return { shortLinkWarnings:shortLinkWarnings([...unique.values()]), productionIssues:issues, samples: report, cards: [...mechanisms], variants: variants.map(v => v.id),
    status: "未验证", executionAuthorized: false };
}

// Read-only import. One incumbent vs one challenger. Repeat orders require buyer keys.
// Never return raw order keys or treat diagnostic events as purchases.
export function compareVideo(data, result, directory) {
  const summary = videoResearch(data, directory);
  const p = data.plan;
  requireThat(p && ["actual", "fixture"].includes(result.kind) && result.authorized === true, "缺数据授权或类型");
  fields(result, "source currency");
  requireThat(/^[A-Z]{3}$/.test(result.currency), "缺币种");
  requireThat(["id","platform","traffic","unit","attribution","window","primary","denominator"].every(k => result[k] === p[k]) &&
    result.control?.plan === p.control && result.variant?.plan === p.challenger, "混合实验、平台、流量或版本");
  const seen = new Set(), assigned = new Map();
  const details = Object.create(null);
  const keyed = [result.control,result.variant].some(row=>row.orders?.some(o=>o.buyerId!==undefined));
  const repeat = p.orderScope === "all";
  requireThat(!repeat || result.firstOrderOnly === false, "订单范围与计划不符");
  if (p.currency) requireThat(result.currency === p.currency, "计划币种不符");
  const blockers = [];
  function arm(row) {
    const status = reconcileOrders(row);
    if (status.status !== "matched") blockers.push(row.plan + " 订单未对平");
    const buyers = new Set();
    let revenue = 0;

    if (repeat || keyed) for (const order of row.orders) {
      requireThat(text(order.buyerId) && order.buyerId === order.buyerId.trim(), "缺脱敏购买者键");
      const previous = assigned.get(order.buyerId);
      requireThat(!previous || (repeat && previous === row.plan), "跨组购买者或重复首购");
      assigned.set(order.buyerId,row.plan);
      buyers.add(order.buyerId);
    }
    for (const order of row.orders) {
      requireThat(!seen.has(order.id) && order.currency === result.currency && order.amountMinor > 0,
        "跨组订单重复、混币或非付款订单");
      seen.add(order.id);
      revenue += order.amountMinor;
    }
    requireThat(Number.isSafeInteger(revenue), "订单金额超界");
    const costPerOrder = acquisitionCost(row.spend, status.orders, row.variableCost);
    if (p.primary === "costPerOrder" && costPerOrder === null) blockers.push("缺获客投入或有效订单分母");
    const diagnostics = {};
    for (const k of ["impressions","views","completed","shares","clicks","leads"]) {
      if (row[k] == null) continue;
      requireThat(count(row[k]), "无效诊断指标 " + k);
      diagnostics[k] = row[k];
    }
    details[row.plan] = { reconciliation: status, spend: row.spend ?? null, costPerOrder, diagnostics };
    return { plan: row.plan, n: row.n, buyers: repeat || keyed ? buyers.size : status.orders, target: p.target, revenue,
      mature: row.mature, refunds: row.refunds, variableCost: row.variableCost };
  }
  const control = arm(result.control), variant = arm(result.variant);
  const check = pricingExperiment({ control, variant, unit: p.unit, randomized: result.randomized,
    guardrailsPassed: result.guardrailsPassed });
  blockers.push(...check.blockers);
  const cpa = details[p.challenger].costPerOrder;
  if (p.maxCostPerOrder !== undefined && cpa !== null && cpa > p.maxCostPerOrder)
    blockers.push("实验组单笔获客成本超过预设上限");
  if (result.controlsHeld !== true || result.stopMet !== true || (!repeat && result.firstOrderOnly !== true)) blockers.push("控制条件、停表或首购口径未确认");
  if (result.kind === "fixture") blockers.push("合成夹具");
  return { ...summary, experiment: p.id, kind: result.kind, currency: result.currency, primary: p.primary,
    attestationNote: "授权、实拍复核、官方规则复核与数据真实性均为人工声明，脚本仅校验结构、对账与算术",
    card: data.variants.find(v=>v.id===p.challenger).card, blockers,
    control: {...check.control,...details[p.control]}, variant: {...check.variant,...details[p.challenger]},
    status: blockers.length ? "未验证" : "待人工复核", srm: check.srm,
    conversionOnly: blockers.length ? null : check.conversionOnly,
    deltaPerUnit: blockers.length ? null : check.deltaPerUnit, note: check.note };
}

export function checkVideoDraft(directory, body) {
  requireThat(directory, "缺战役目录");
  const data = readJSON(local(resolve(directory), "video-research.json"));
  const report = videoResearch(data, resolve(directory));
  const scripts = new Set();
  for (const key of [...report.samples.map(s => s.id), ...report.cards, ...(data.plan ? [data.plan.id] : [])]) {
    requireThat(hasId(body, key), "正文缺引用 " + key);
  }
  requireThat(/^成交验证[：:]\s*未验证/m.test(body), "创意稿成交验证须标未验证，实测结论另见 analytics.md");
  for (const v of data.variants) {
    const sections = body.split(/^## /m).slice(1).filter(part => part.split("\n")[0].trim() === v.id);
    requireThat(sections.length === 1, v.id + " 方案缺失或重复");
    const section = sections[0];
    requireThat(section?.includes(v.reason) && hasId(section, v.card), v.id + " 缺方案、理由或机制 ID");
    const keys = ["假设", "脚本", "分镜", "证据", "CTA", "提示词", "实拍与AI", "平台", "权利", "AI标识"];
    const labels = [...section.matchAll(new RegExp("^[ \\t]*(" + keys.join("|") + ")[：:]", "gm"))];
    for (const key of keys) {
      const i = labels.findIndex(m => m[1] === key);
      requireThat(i >= 0 && !labels.slice(i+1).some(m => m[1] === key), v.id + " 缺失或重复 " + key);
      const value = section.slice(labels[i].index + labels[i][0].length, labels[i+1]?.index).trim();
      requireThat(value, v.id + " 缺 " + key);
      if (!["脚本","分镜","证据"].includes(key)) continue;
      const normalized = value.normalize("NFKC").replace(/[\p{P}\p{S}\s]+/gu,"");
      requireThat([...normalized].length >= 2, v.id + " 内容过短 " + key);
      if (key === "脚本") {
        requireThat(!scripts.has(normalized), v.id + " 脚本与其他版本完全相同");
        scripts.add(normalized);
      }
    }
  }
  return report;
}

if (isMain(import.meta.url)) {
  try {
    const [, , dir, file] = process.argv;
    requireThat(dir, "Usage: video-research.mjs <campaign-directory> [results.json]");
    const directory = resolve(dir);
    const data = readJSON(local(directory, "video-research.json"));
    if (file) requireThat(lstatSync(file).isFile(), "结果文件不可为链接");
    const report = file ? compareVideo(data, readJSON(readFileSync(file, "utf8")), directory) : videoResearch(data, directory);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
