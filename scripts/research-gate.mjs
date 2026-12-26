import { existsSync } from "node:fs";
import { join } from "node:path";
import { evaluateEvidence } from "./evidence.mjs";
import { visibleProse } from "./lib.mjs";
import { researchStatus, readResearchData, sourceKey } from "./research.mjs";
import { checkCitations } from "./check-citations.mjs";

const consumers = new Set(["insight.md", "compete.md", "monitor.md", "selection.md", "product.md", "strategy.md"]);
const uses = new Set(["directional", "pricing", "ranking", "traffic-forecast", "budget", "market-entry"]);
const hypothesis = /\[(推断|假设)[^\]]*\]/u;

function requireField(ok, message) {
  if (!ok) throw new Error(message);
}

function nonblank(value) {
  return typeof value === "string" && Boolean(value.trim());
}

// Shared ledger. Numeric observations retain the existing evidence.mjs contract.
// A source's independence and what its text actually supports still need review.
export function validateResearchEvidence(sources, evidence) {
  requireField(Array.isArray(sources), "Expected sources.json array");
  const origins = new Map();
  const projected = sources.map(({ id, origin, locator, date, summary }) => {
    requireField(nonblank(summary), id + ": missing source summary");
    requireField(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
      && new Date(date).toISOString().startsWith(date), id + ": invalid source date");
    requireField(nonblank(origin), id + ": missing origin");
    origins.set(id, origin.trim().toLowerCase());
    return { id, origin, locator: sourceKey(locator) };
  });
  const { claims, rows = [], decisions = [], defaultKind } = evidence;
  evaluateEvidence({ sources: projected, rows, decisions, ...(defaultKind !== undefined && { defaultKind }) });
  requireField(Array.isArray(claims) && claims.length, "Missing research claims");
  const byId = new Map();
  const linked = new Set();
  for (const claim of claims) {
    const { id, statement, counter, grade, sources: refs, use = "directional" } = claim;
    requireField(nonblank(id) && /^E\d+$/.test(id) && !byId.has(id), "Invalid or duplicate claim ID: " + id);
    requireField(nonblank(statement) && nonblank(counter), id + ": missing statement or counterevidence");
    requireField(nonblank(grade) && /^[ABCDE]$/.test(grade) && uses.has(use), id + ": invalid grade or decision use");
    requireField(Array.isArray(refs) && new Set(refs).size === refs.length, id + ": invalid source list");
    for (const ref of refs) {
      requireField(origins.has(ref), id + ": unknown source " + ref);
      linked.add(origins.get(ref));
    }
    const count = new Set(refs.map(ref => origins.get(ref))).size;
    requireField(count >= (grade === "B" ? 2 : grade === "E" ? 0 : 1), id + ": insufficient independent origins");
    requireField(use === "directional" || ["A", "B"].includes(grade), id + ": only A/B support " + use);
    byId.set(id, { ...claim, use });
  }
  return { byId, originCount: linked.size };
}

// Narrow checks on explicit commercial actions. Prose still needs a relevance review.
const zeroSpendOptOut = /^投放[\s*|：:]*(?:(?:现金上限|预算|实付)\s*)?0\s*元[，,\s]+(?:实付\s*0\s*元[，,\s]+)?(?:不买量|不投放|不付费|不安排付费动作)(?:[，,\s|][^\d]*)?$/u;
// A refusal explained solely by staff capacity. Keep mixed amounts blocked.
const staffOnlyOptOut = /^投放\s*(?:不启动|暂停|不安排|取消)[^\d¥￥$元]{0,10}\d+\s*(?:工时|人天|人日|人时)[）)\s]*$/u;
const actions = [
  ["market-entry", /(?:建议|决定|正式|优先)(?:进军|进入|开拓)[^，,。！？；;|\n]{0,14}市场/gu],
  ["budget", /(?:投放|投入|追加|拨款|加投|预算分配|分配预算|预算提高|预算增加|spend|allocate)[^\d，,。！？；;|\n]{0,10}\d|建议投\s*\d|扩大预算|加大投放|增加预算|追加预算|加预算|直接扩量|scale up ads/gi],
  ["pricing", /(?:定价|售价定为|建议售价|price at)[^\d，,。！？；;|\n]{0,8}\d/gi],
  ["ranking", /首批(?:入选|采购|进货|上架)|确定排名|优先采购|first[- ]batch/gi],
  ["traffic-forecast", /(?:预计|预测|forecast)[^，,。！？；;|\n]{0,12}(?:流量|访问量|访客|visits|traffic)[^\d，,。！？；;|\n]{0,8}\d/gi],
];
const decisionFieldRe = /^\s*(?:[-*+]\s+|[\d一二三四五六七八九十]+[.、)]\s*)?(替代方案|关键反证|止损条件|增量订单|单笔贡献分|新增成本分)[：:]\s*(.*)$/u;

function parseDecisionField(line) {
  return line.replace(/\*\*/g, "").match(decisionFieldRe);
}

function checkActionUses(line, byId, number, detected) {
  const warnings = [];
  for (const sentence of line.split(/[。！？；;]|(?<=\.)\s+/u)) {
    const refs = [...sentence.matchAll(/\[(E\d+)\]/g)].map(m => byId.get(m[1]));
    const text = sentence.replace(/\[E\d+\]/g, "")
      .replace(/^\s*#*\s*预算分配[：:\s]*(?=用户给定|用户提供|用户指定|建议|暂不|压力测试|情景测算)/u, "");
    for (const [use, pattern] of actions) {
      for (const action of text.matchAll(pattern)) {
        const before = text.slice(0, action.index);
        const tail = text.slice(action.index + action[0].length);
        // Only an explicit opt-out with no further amount in this sentence.
        if (use === "budget" && (zeroSpendOptOut.test(text.slice(action.index)) ||
            staffOnlyOptOut.test(text.slice(action.index)))) continue;
        // Skip non-monetary time/count quantities such as "投入 2 小时" or "投放 3 篇".
        if (use === "budget" && /\d/.test(action[0])) {
          const unit = tail.match(/^[\d,.]*\s*(小时|分钟|工时|人天|人日|人时|篇|条|个|次|场|款|版|份|套|组|人|位|天|周|月|年)/u);
          const hasCurrency = /(?:元|万元|亿元|¥|￥|\$|USD|RMB|块)/i.test(action[0]);
          if (unit && !hasCurrency) continue;
        }
        if (/(?:暂缓|不要|不应|不宜|不再|不建议|禁止|暂停|不得|没有|无需|无须|不|未|无|零|\bdo not|\bno)\s*(?:直接|继续|额外|新增)?\s*$/i.test(before)) continue;
        if (/(?:用户给定|用户指定|用户提供|情景测算|压力测试|假设情景|历史|当前|目前|现行|原有|现有|既有|上期|上月|上周|(?:竞品|对手|同行|友商)(?:\s*[A-Za-z0-9\u4e00-\u9fff]{1,8})?|市场主流|行业平均)(?:的)?[：: ]*$/u.test(before)) continue;
        detected.add(use);
        const matched = refs.some(c => c?.use === use && ["A", "B"].includes(c?.grade));
        if (!matched) {
          warnings.push({ line: number, detail: "请在同一句引用用途匹配的 A/B 证据（" + use + "）" });
        }
      }
    }
  }
  return warnings;
}

// Advisory only. The existing publication gate still decides whether a file may be saved.
function reviewDecision(lines, byId, hasLedger) {
  const detected = new Set();
  const missing = lines.flatMap((line, i) =>
    parseDecisionField(line) ? [] : checkActionUses(line, byId, i + 1, detected));
  if (!detected.size) return { blockers: [], warnings: [] };
  const issues = [];
  if (missing.length) issues.push("请为每项建议补充同句、用途匹配的 A/B 证据");
  const fields = new Map();
  for (const line of lines) {
    const pair = parseDecisionField(line);
    if (!pair) continue;
    const [, key, value] = pair;
    if (fields.has(key)) issues.push(key + "重复，请逐个方案复核");
    fields.set(key, value.trim());
  }
  for (const key of ["替代方案", "关键反证", "止损条件"]) {
    const value = fields.get(key)?.replace(/\[E\d+\]/g, "").trim();
    if (!value || !/[\p{L}\p{N}]{2}/u.test(value) || /^(待填|待定|待补充|暂无|TODO|TBD)$/i.test(value)) {
      issues.push("请补充" + key);
    }
  }
  let netContribution;
  if (detected.has("budget")) {
    const numbers = ["增量订单", "单笔贡献分", "新增成本分"].map(key => {
      const raw = fields.get(key)?.replace(/\s*\[E\d+\]\s*/g, "").trim();
      return raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
    });
    const [orders, margin, cost] = numbers;
    const gross = orders * margin;
    if (!numbers.every(Number.isSafeInteger) || !Number.isSafeInteger(gross) || cost === 0) {
      issues.push("请填写非负整数的增量订单、单笔贡献分和大于零的新增成本分，金额以分计");
    } else {
      netContribution = gross - cost;
      if (netContribution <= 0) issues.push("增量净贡献未超过零，暂缓投放");
    }
  }
  return { blockers: [], warnings: hasLedger ? missing : [],
    decision: { ok: !issues.length, uses: [...detected], issues, netContribution } };
}

function validateReferences(lines, byId, primary) {
  const referenced = new Set();
  for (const [i, line] of lines.entries()) {
    if (primary && !parseDecisionField(line) && !hypothesis.test(line) && /(?:\d[\d,.]*\s*(?:%|元|亿元|万元)|[¥$€£]\s*\d)/u.test(line)) {
      requireField(/\[E\d+\]/.test(line), "L" + (i + 1) + ": link the figure to a claim");
    }
    for (const [, id] of line.matchAll(/\[(E\d+)\]/g)) {
      const claim = byId.get(id);
      requireField(claim, "Unknown claim " + id);
      requireField(!["D", "E"].includes(claim.grade) || hypothesis.test(line),
        "L" + (i + 1) + ": " + id + " needs [推断] or [假设]");
      referenced.add(id);
    }
  }
  requireField(referenced.size, "Cite at least one claim with [E1] etc.");
  if (!primary) return;
  for (const id of byId.keys()) requireField(referenced.has(id), "Uncited claim: " + id);
  for (const warning of checkCitations(lines.join("\n"))) {
    requireField(!warning.reason && /\[E\d+\]/.test(lines[warning.line - 1]),
      "L" + warning.line + ": " + (warning.reason || "cite a claim or label an assumption"));
  }
}

export function researchCheck(content, file, mode, directory) {
  const primary = file === "research.md";
  const checkActions = primary || ["strategy.md", "channel.md", "selection.md", "product.md"].includes(file);
  if (!primary && !consumers.has(file) && !checkActions) return { blockers: [], warnings: [] };
  const read = name => readResearchData(directory, name);
  const hasLedger = existsSync(join(directory, "research", "evidence.json"));
  const body = visibleProse(content);
  const lines = body.split(/\r?\n/);
  const cites = /\[E\d+\]/.test(body);
  const complete = byId => checkActions ? reviewDecision(lines, byId, hasLedger) : { blockers: [], warnings: [] };
  try {
    if (!hasLedger) {
      if (cites) throw Error("Cited claims require research/evidence.json");
      if (primary && ["standard", "deep", "exhaustive", "full"].includes(mode)) {
        throw new Error("Missing research/evidence.json. Run research.mjs init first");
      }
      if (["insight.md", "compete.md", "monitor.md"].includes(file) && ["full", "competitor", "assortment"].includes(mode)) {
        requireField(/https?:\/\/\S+|\[实测·[^\]]+\]/.test(body) || (hypothesis.test(body) && /待验证/.test(body)),
          "Provide a source, or mark [推断] and 待验证");
      }
      return complete(new Map());
    }
    const evidence = read("evidence");
    const emptyDraft = !primary && !cites && evidence.claims?.length === 0 && !existsSync(join(directory, "research.md"));
    if (emptyDraft || (file === "channel.md" && !cites)) {
      return complete(new Map());
    }
    const { byId, originCount } = validateResearchEvidence(read("sources"), evidence);
    validateReferences(lines, byId, primary);
    const status = researchStatus(directory);
    const queried = new Set(status.sourceIds);
    for (const claim of byId.values()) {
      for (const ref of claim.sources) requireField(queried.has(ref), "Source not in queries: " + ref);
    }
    for (const row of evidence.rows ?? []) {
      for (const obs of row.observations ?? []) requireField(queried.has(obs.source), "Observation not in queries: " + obs.source);
    }
    if (primary) {
      const level = mode === "full" ? "deep" : mode ?? status.level;
      requireField(status.level === level, "Research level mismatch: " + status.level + " vs " + level);
      requireField(status.action === "stop", "Incomplete research: " + [status.reason, ...status.missing].join(", "));
      const minimum = ["deep", "exhaustive"].includes(level) ? 2 : 1;
      if (originCount < minimum || byId.size < minimum || (status.belowTarget && nonblank(read("queries").stopReason))) {
        requireField(/证据不足/.test(body) && /待验证/.test(body) && [...byId.values()].every(c => c.use === "directional")
          && !(evidence.decisions ?? []).some(d => d.use !== "directional"),
          "Insufficient evidence. State 证据不足 and 待验证 and use directional claims only");
      }
    }
    return complete(byId);
  } catch (error) {
    return { blockers: [{ type: "research", detail: error.message }], warnings: [] };
  }
}

export function researchBlockers(content, file, mode, directory) {
  return researchCheck(content, file, mode, directory).blockers;
}
