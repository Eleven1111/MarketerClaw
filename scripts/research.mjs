#!/usr/bin/env node
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { parseDelimited } from "./analyze-csv.mjs";
import { isMain } from "./is-main.mjs";

export function sourceKey(locator) {
  if (!/^https?:\/\//i.test(locator)) return locator.trim();
  const url = new URL(locator);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|layout$|recommended_by$|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href.replace(/\/$/, "");
}

export const dimensions = "规模 结构 需求 阻力 竞争 替代 价格 渠道 内容 盈利 技术 空白 失败 跨市场".split(" ");
export const budgets = {
  quick: { minSources: 5, maxSources: 10, minRounds: 1, maxRounds: 1 },
  standard: { minSources: 15, maxSources: 30, minRounds: 2, maxRounds: 3 },
  deep: { minSources: 40, maxSources: 80, minRounds: 4, maxRounds: 6 },
  exhaustive: { minSources: 100, maxSources: null, minRounds: 6, maxRounds: null },
};
const terms = [
  "市场规模 成交 数据来源", "市场份额 头部 长尾", "用户 求助 怎么解决", "差评 退款 放弃购买",
  "竞品 销量 排行", "免费替代 开源", "成交价 折扣 付费", "购买渠道 搜索词", "测评 使用教程",
  "成本 获客 售后 利润", "AI 自动化 新功能", "缺少功能 希望支持", "失败 卖不出去 停运", "revenue reviews alternatives failed",
];
const headers = {
  voc: "source,cluster,segment,voice,scene,workaround,loss,payment,decision",
  competitors: "source,cluster,name,market,channel,price,currency,sales",
};
const nonempty = value => typeof value === "string" && value.trim().length > 0;
const json = value => JSON.stringify(value, null, 2) + "\n";

function check(path, dir = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !(dir ? stat.isDirectory() : stat.isFile())) throw Error("Invalid or linked research path: " + path);
  return Boolean(stat);
}

function folder(dir) {
  const base = resolve(dir);
  check(join(base, ".."), true);
  check(base, true);
  const path = join(base, "research");
  check(path, true);
  return path;
}

function read(path) {
  if (!check(path)) throw Error("Missing research file: " + path);
  return readFileSync(path, "utf8");
}

// Previous observations are leads only. Do not credit a source until it is checked again.
function history(dir) {
  const previous = join(folder(dir), "sources.json");
  if (check(previous)) return JSON.parse(read(previous)).map(({ locator, date, summary }) => ({ locator, date, summary }));
  const report = read(join(dir, "research.md"));
  return [...new Set([...report.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g)].map(m => m[1]))].map(locator => ({ locator }));
}

export function campaignResearchLevel(dir, fallback = "quick") {
  if (check(join(folder(dir), "queries.json"))) {
    const { level } = readResearchData(dir, "queries");
    if (!Object.hasOwn(budgets, level)) throw Error("Invalid research level");
    return level;
  }
  const brief = join(dir, "brief.md");
  if (!check(brief)) return fallback;
  const level = read(brief).match(/^> 研究档位 (quick|standard|deep|exhaustive|full)$/m)?.[1];
  return level === "full" ? "deep" : level ?? fallback;
}

export function initResearch(dir, level = campaignResearchLevel(dir), reuse, topic = basename(resolve(dir))) {
  if (level === "full") level = "deep";
  if (!Object.hasOwn(budgets, level) || !nonempty(topic)) throw Error("Expected quick, standard, deep or exhaustive and a topic");
  const path = folder(dir);
  const queries = dimensions.map((name, i) => "| " + name + " | " + topic + " " + terms[i] + " |");
  const files = {
    "plan.md": ["# " + topic, "", "## 决策、目标市场与可推翻假设", "", "## 建议检索词（执行后才写入 queries.json）",
      "| 维度 | 检索词 |", "|---|---|", ...queries, ""].join("\n"),
    "queries.json": json({ level, queries: [], gaps: {}, stopReason: "" }),
    "sources.json": "[]\n",
    "evidence.json": json({ claims: [], rows: [], decisions: [] }),
    "voc.csv": headers.voc + "\n",
    "competitors.csv": headers.competitors + "\n",
    "hypotheses.md": "# 假设、检验方法、证据与结论修正\n",
    "contradictions.md": "# 反例、口径差异与适用边界\n",
    "gaps.md": "# 未解决问题、决策影响与补证办法\n",
  };
  if (reuse) {
    if (resolve(dir) === resolve(reuse)) throw Error("Reuse requires a separate campaign");
    files["history.json"] = json(history(reuse));
  }
  const missing = Object.keys(files).filter(name => !check(join(path, name)));
  if (!missing.includes("queries.json") && JSON.parse(read(join(path, "queries.json"))).level !== level) {
    throw Error("Existing research level differs. Resume with its original level.");
  }
  mkdirSync(path, { recursive: true });
  for (const name of missing) writeFileSync(join(path, name), files[name], { flag: "wx" });
  return { path, level, budget: budgets[level], created: missing };
}

function clusters(path, name, ids) {
  const csv = read(join(path, name + ".csv"));
  if (csv.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] !== headers[name]) throw Error("Expected CSV header " + headers[name]);
  const groups = new Map();
  const seen = new Set();
  for (const row of parseDelimited(csv)) {
    const sample = name === "voc" ? row.voice : row.name;
    if (!ids.has(row.source) || !row.cluster || !sample) throw Error("Invalid source, cluster or sample in " + name);
    const key = JSON.stringify([row.source, sample]);
    if (seen.has(key)) continue;
    seen.add(key);
    const cluster = row.cluster.normalize("NFKC").toLowerCase();
    const group = groups.get(cluster) ?? { cluster, count: 0, sources: new Set() };
    group.count++;
    group.sources.add(row.source);
    groups.set(cluster, group);
  }
  return [...groups.values()].map(g => ({ ...g, sources: [...g.sources] })).sort((a, b) => b.count - a.count);
}

export function readResearchData(dir, name) {
  if (!["sources", "queries", "evidence"].includes(name)) throw Error("Invalid research data name: " + name);
  return JSON.parse(read(join(folder(dir), name + ".json")));
}

export function researchStatus(dir) {
  const path = folder(dir);
  const { level, queries, gaps = {}, stopReason = "" } = readResearchData(dir, "queries");
  if (!Object.hasOwn(budgets, level) || !Array.isArray(queries) || !gaps || typeof gaps !== "object" || Array.isArray(gaps)
    || Object.entries(gaps).some(([k, v]) => !dimensions.includes(k) || !nonempty(v)) || typeof stopReason !== "string") {
    throw Error("Invalid research level, queries, gaps or stopReason");
  }
  const budget = budgets[level];
  const ids = new Map();
  for (const { id, locator } of readResearchData(dir, "sources")) {
    if (!nonempty(id) || !nonempty(locator) || ids.has(id)) throw Error("Invalid research source: " + id);
    ids.set(id, sourceKey(locator));
  }
  const sourceIds = new Set();
  const locators = new Set();
  const covered = new Set();
  const channels = new Set();
  const gains = [];
  for (const q of queries) {
    if (![q.query, q.channel, q.finding].every(nonempty) || !Number.isInteger(q.round) || q.round < 1
      || q.round < gains.length || q.round > gains.length + 1 || !Array.isArray(q.sources) || q.sources.some(id => !ids.has(id))
      || !Array.isArray(q.dimensions) || !q.dimensions.length || q.dimensions.some(d => !dimensions.includes(d))) {
      throw Error("Invalid query, round order, source or dimension: " + q.query);
    }
    channels.add(q.channel);
    if (q.round > gains.length) gains.push(0);
    const before = locators.size;
    for (const id of q.sources) {
      sourceIds.add(id);
      locators.add(ids.get(id));
    }
    gains[q.round - 1] += locators.size - before;
    if (q.sources.length) for (const d of q.dimensions) covered.add(d);
  }
  const rounds = gains.length;
  const sourceCount = locators.size;
  const missing = dimensions.filter(d => !covered.has(d) && !Object.hasOwn(gaps, d));
  const ready = level === "quick" ? missing.length < dimensions.length
    : level === "standard" ? dimensions.length - missing.length >= 4
    : !missing.length;
  let reason = "";
  if (rounds >= budget.minRounds && ready) {
    if (nonempty(stopReason)) reason = stopReason;
    else if (budget.maxRounds && rounds >= budget.maxRounds || budget.maxSources && sourceCount >= budget.maxSources) reason = "budget";
    else if (rounds > 1 && gains.at(-1) === 0) reason = "saturated";
    else if (sourceCount >= budget.minSources) reason = "target";
  }
  const prior = check(join(path, "history.json")) ? JSON.parse(read(join(path, "history.json"))) : [];
  return {
    level, budget, action: reason ? "stop" : "continue", reason, rounds, gains, sourceCount, sourceIds: [...sourceIds],
    belowTarget: sourceCount < budget.minSources, channels: [...channels], covered: [...covered], gaps, missing,
    pendingHistory: prior.filter(s => !locators.has(sourceKey(s.locator))).map(s => s.locator),
    voc: clusters(path, "voc", ids), competitors: clusters(path, "competitors", ids),
  };
}

if (isMain(import.meta.url)) {
  try {
    const { values, positionals: [cmd, dir, level, ...extra] } = parseArgs({
      allowPositionals: true, options: { reuse: { type: "string" }, topic: { type: "string" } },
    });
    if (!dir || extra.length || !(cmd === "init" || (cmd === "status" && !level && !Object.keys(values).length))) {
      throw Error("Usage: research.mjs init <dir> [level] [--topic text] [--reuse oldDir] | status <dir>");
    }
    console.log(json(cmd === "init" ? initResearch(dir, level, values.reuse, values.topic) : researchStatus(dir)).trim());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
