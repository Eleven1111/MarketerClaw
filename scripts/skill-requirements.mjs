// Optional output modes. Label aliases keep presence checks usable for bilingual campaigns.
// Each tool is an installed CLI and (where applicable) its actual subcommand.
import { checkVideoDraft } from "./video-research.mjs";
import { checkVoiceDraft } from "./voice-evidence.mjs";
import { visibleProse } from "./lib.mjs";
import { researchBlockers, researchConsumers } from "./research-gate.mjs";
import { readResearchData } from "./research.mjs";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { SKILLS, ownerFor } from "./skill-registry.mjs";
import { isMain } from "./is-main.mjs";

function mode(fields = [], tools = []) {
  return { fields, tools };
}

const MODES = {
  "mc-aigc": {
    "video-research": { ...mode(["视频样本", "机制卡", "成交验证"], ["video-research.mjs", "video-workflow.mjs"]), labeledFile: "aigc.md" },
    matrix: mode(["平台|platform", "数量|quantity|count", "工具|模型|tool|model", "优先级|priority", "AI 标识|AI标识|AI label|AI disclosure"]),
    video: mode(["构图|composition", "动作|action", "光线|lighting", "运镜|camera", "声音|音效|音频|人声|音乐|SFX|audio"]),
  },
  "mc-analytics": {
    tracking: mode(["决策|decision", "成功信号|success signal", "去重键|deduplication key", "观察窗口|observation window", "接收证据|receipt evidence", "核验状态|verification status"], ["reconcile-orders.mjs"]),
    design: mode(["假设|hypothesis", "主指标|primary metric", "护栏指标|guardrail", "随机单位|randomization unit", "基线|baseline", "MDE|最小可检测", "样本量|sample size", "停表条件|stopping rule"], ["calc-marketing.mjs mde"]),
    experiment: mode(["p 值|p值|p-value|p_value", "置信区间|confidence interval|CI", "样本比例|SRM"], ["calc-marketing.mjs ab-test"]),
    dashboard: mode(["高管|executive", "渠道|channel", "客户|customer", "阈值|threshold"], ["analyze-csv.mjs anomaly"]),
  },
  "mc-automation": {
    workflow: mode(["触发|trigger", "退出|exit", "静默|抑制|suppression", "频控|频率|frequency", "分支|branch", "素材|assets"]),
  },
  "mc-brand": {
    positioning: mode(["替换|替代|substitution", "反面|opposite", "落地|触点|touchpoint", "RTB|可核实|证据|evidence"]),
    narrative: mode(["冲突|conflict", "角色|role", "母题|motif", "情感弧线|emotional arc"]),
  },
  "mc-cmo": { route: mode([], ["skill-contract.mjs"]) },
  "mc-community": {
    segmentation: mode(["门槛|阈值|threshold", "升级|promotion", "降级|downgrade", "召回|win-back|reactivation"], ["analyze-csv.mjs rfm"]),
  },
  "mc-content": {
    matrix: mode(["标题|headline|title", "形态|形式|format", "开头|开场|hook|opening", "论据|依据|证据|evidence", "CTA|行动指令|行动号召"]),
  },
  "mc-copy": {
    variants: mode(["主版本|主稿|primary", "备选 A|备选A|版本 A|版本A|alternative A", "备选 B|备选B|版本 B|版本B|alternative B"]),
  },
  "mc-diagnose": {
    audit: mode(["症状|symptom", "根因|根本原因|root cause", "修复|改进|repair|remediation", "ICE", "mc-"], ["analyze-csv.mjs anomaly", "check-site-signals.mjs"]),
  },
  "mc-dtc": {
    "landing": { ...mode(["流量承诺", "主指标"]), labeledFile: "dtc.md" },
    blueprint: mode(["追踪|埋点|tracking", "转化|conversion", "支付|payment", "物流|履约|shipping|fulfillment", "售后|support", "上线|launch"], ["check-site-signals.mjs", "check-schema.mjs", "calc-marketing.mjs unit-econ"]),
  },
  "mc-geo": {
    audit: mode(["爬虫|crawler", "引用|citation", "实体|entity", "监测|监控|monitor"], ["check-site-signals.mjs", "check-schema.mjs"]),
  },
  "mc-insight": {
    "voice": { ...mode(["原话", "来源", "购买阻力", "切换动机", "记忆建议"], ["voice-evidence.mjs"]), labeledFile: "insight.md" },
    full: mode(["反共识检验|counter-consensus|counterexample", "反转|反过来|reversal", "反例|反驳|counterexample"]),
  },
  "mc-kol": {
    brief: mode(["红线|禁区|red line|boundaries", "创作自由|发挥空间|creative freedom", "广告|合作|ad disclosure|paid partnership"]),
  },
  "mc-livestream": {
    assortment: mode(["时段|time slot", "商品|product", "角色|role", "直播价|live price", "库存|inventory", "GMV", "话术|script"]),
    metrics: mode(["GPM", "UV", "CTR|点击率", "CVR|转化率", "ROI"], ["calc-marketing.mjs gpm"]),
  },
  "mc-memory": { init: mode([], ["memory-ops.mjs init"]), check: mode([], ["memory-ops.mjs check"]) },
  "mc-monitor": {
    competitor: mode(["威胁|threat", "竞品|竞争|competitor", "价值曲线|value curve"]),
    assortment: mode(["价格带|price band", "新品|new product", "促销|promotion"]),
    sentiment: mode(["升格|升级|escalation", "跨平台|跨端|cross-platform"]),
  },
  "mc-orchestrate": {
    "free-tool": { ...mode(["用户任务", "免费结果", "自愿留资", "合格线索", "成本上限", "停止条件"], ["skill-requirements.mjs free-tool"]), labeledFile: "channel.md" },
    channel: mode(["主阵地|主渠道|primary channel", "辅助阵地|辅助渠道|secondary channel", "达人|creator|influencer", "投放|paid media", "约束|限制|constraints", "监测|监控|monitoring"]),
    pipeline: mode([], ["skill-requirements.mjs plan"]),
  },
  "mc-poster": {
    specification: mode(["文案|headline|copy", "布局|排版|layout", "配色|颜色|palette|color|colour", "对比度|contrast"], ["check-brand-handles.mjs contrast"]),
  },
  "mc-product": {
    "pricing": { ...mode(["套餐", "随机单位", "每人净贡献", "护栏", "停表条件"], ["pricing-experiment.mjs"]), labeledFile: "product.md" },
    brief: mode(["价值主张|value proposition", "规格|specification", "认证|certification", "首用|first use", "实证时刻|proof moment", "不做|反定义|out of scope"]),
    naming: mode(["域名|domain", "商标|trademark"], ["check-brand-handles.mjs domain"]),
  },
  "mc-report": {
    weekly: mode(["目标|goal", "触发|trigger", "根因|根本原因|root cause", "下周|next week"]),
    full: mode(["目标|goal", "平台|channel", "预算|budget", "竞品|competitor", "SOP", "下阶段|下一阶段|next stage"]),
  },
  "mc-research": {
    quick: mode(["机会|风险|opportunity|risk"], ["research.mjs status"]),
    ...Object.fromEntries(["standard", "deep", "exhaustive", "full"].map(level =>
      [level, mode(["行业|市场规模|market size", "趋势|trend", "人群|audience", "搜索|search", "机会|opportunit", "风险|risk", "反共识|反例|counterexample"], ["research.mjs status"])])),
  },
  "mc-retain": {
    "activation": { ...mode(["注册队列", "首次价值", "观察窗口", "流失", "验证动作"], ["activation.mjs"]), labeledFile: "retain.md" },
    segmentation: mode(["RFM", "GMV", "留存|retention", "补货|replenishment"], ["analyze-csv.mjs rfm", "analyze-csv.mjs cohort"]),
    promotion: mode(["毛利|margin", "赠品|gift", "包邮|运费|shipping"], ["calc-marketing.mjs unit-econ", "skill-requirements.mjs promotion"]),
    economics: mode(["毛利|margin", "CLV", "CAC"], ["calc-marketing.mjs unit-econ", "calc-marketing.mjs clv"]),
  },
  "mc-review": {
    verdict: mode(["verdict", "round", "scores", "findings"], ["check-deliverable.mjs", "skill-requirements.mjs review"]),
  },
  "mc-selection": {
    comparison: mode(["需求|demand", "竞争|competition", "利润|毛利|profit|margin", "营销|营销与评价|marketing", "平台|platform", "供应链|supply chain", "合规|compliance"], ["calc-marketing.mjs unit-econ", "skill-requirements.mjs selection"]),
  },
  "mc-seo": {
    "alternatives": { ...mode(["搜索意图", "适合对方", "迁移成本"]), labeledFile: "seo.md" },
    keyword: mode(["关键词|keyword", "搜索量|search volume", "竞争|competition", "意图|intent", "排名|rank", "目标页|target page", "ICE"]),
    technical: mode([], ["check-site-signals.mjs", "check-schema.mjs"]),
  },
};

export function requirementsFor(skill) {
  if (!Object.hasOwn(MODES, skill)) throw new Error("Unknown skill: " + skill);
  return MODES[skill];
}

function labeledValue(body, field) {
  return new RegExp("^[ \\t]*(?:[-*] )?" + field + "[：:][ \\t]*(.*)$", "mu").exec(body)?.[1];
}

// A saved draft may no longer have its original prompt. Require two distinct
// structured labels in the correct file; ordinary prose never selects a mode.
export function draftMode(content, skill, file) {
  for (const [name, spec] of Object.entries(MODES[skill] ?? {})) {
    if (spec.labeledFile !== file) continue;
    const body = visibleProse(content);
    if (spec.fields.filter(field => labeledValue(body, field) !== undefined).length >= 2) return name;
  }
}

export function checkSkillRequirements(content, skill, selectedMode, directory) {
  if (!selectedMode) return [];
  const modes = requirementsFor(skill);
  if (!Object.hasOwn(modes, selectedMode)) throw new Error("Unknown mode for " + skill + ": " + selectedMode);
  if (skill === "mc-review" && selectedMode === "verdict") {
    try {
      reviewFeedback(readReviewDecision(content));
    } catch (error) {
      return [{ field: error.message, source: "mc-review/verdict" }];
    }
  }
  const body = selectedMode === "verdict" ? content : visibleProse(content);
  const lower = body.toLowerCase();
  const spec = modes[selectedMode];
  const issues = spec.fields.flatMap((field) => {
    if (spec.labeledFile) {
      if (meaningful(labeledValue(body, field) ?? "")) return [];
      return [{ field, source: skill + "/" + selectedMode }];
    }
    const labels = field.split("|");
    if (labels.some(label => hasLabel(lower, label))) return [];
    return [{ field: labels[0], source: skill + "/" + selectedMode }];
  });
  if (selectedMode === "video-research") {
    try { checkVideoDraft(directory, body); }
    catch (error) { issues.push({ field: error.message, source: "mc-aigc/video-research" }); }
  }
  if (selectedMode === "voice" && directory !== undefined) {
    const problem = checkVoiceDraft(body, directory);
    if (problem) issues.push({ field: problem, source: skill + "/voice" });
  }
  if (selectedMode === "free-tool") {
    issues.push(...checkSkillRequirements(content, skill, "channel"));
    if (/^(?:[-*] )?(?:自愿留资|免费结果)[：:].*(?<!不)(?:必须|强制|需先|先填|先留).*(?:邮箱|留资|手机号|联系方式)/mu.test(body)) {
      issues.push({ field: "免费结果不得强制留资", source: skill + "/free-tool" });
    }
  }
  if (selectedMode === "landing" || selectedMode === "alternatives") {
    const problem = auditTable(body, selectedMode);
    if (problem) issues.push({ field: problem, source: skill + "/" + selectedMode });
  }
  return issues;
}

function meaningful(text) {
  return /[\p{L}\p{N}]/u.test(text) && !/^(?:待填|待补|无|暂无|TODO|TBD|N\/A)$/i.test(text.trim());
}

function cellMeaningful(text) {
  const trimmed = text.trim();
  if (!meaningful(trimmed)) return false;
  return /[\p{L}]{2,}|\p{Script=Han}{2,}/u.test(trimmed);
}

function isValidIsoDate(text) {
  const date = new Date(text);
  return Number.isFinite(date.getTime()) && date <= new Date() && date.toISOString().slice(0, 10) === text;
}

function landingBucket(label) {
  if (/首屏|hero/i.test(label)) return "首屏";
  if (/信任|trust|保障|售后/i.test(label)) return "信任";
  if (/行动|cta|下单|按钮|转化/i.test(label)) return "行动";
  return label.trim();
}

function auditTable(body, mode) {
  const landing = mode === "landing";
  const columns = landing ? ["模块", "可见证据", "阻力假设", "单项改动", "验证指标"]
    : ["维度", "我方", "对方", "我方来源", "对方来源", "核验日期"];
  const patterns = landing
    ? [/^(?:页面)?模块$/, /^(?:可见)?证据$/, /^(?:阻力|犹豫)(?:假设)?$/, /^(?:单项)?改动(?:建议)?$/, /^(?:验证)?指标$/]
    : [/^(?:对比)?维度$/, /^我方$/, /^(?:对方|竞品)$/, /^我方来源$/, /^(?:对方|竞品)来源$/, /^(?:核验)?日期$/];
  const rows = body.split("\n").map(line => line.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim()));
  const header = rows.findIndex(row => row.length === columns.length && row.every((cell, i) => patterns[i].test(cell)));
  if (header < 0) return "缺少表头 " + columns.join("|");
  const seen = new Set();
  for (const row of rows.slice(header + 1)) {
    if (row.length === 1) break;
    if (row.every(cell => /^:?-+:?$/.test(cell))) continue;
    if (row.length !== columns.length || !row.every((cell, i) => {
      if (!landing && i === 5) return isValidIsoDate(cell);
      if (!landing && (i === 1 || i === 2)) return meaningful(cell);
      return cellMeaningful(cell);
    })) {
      return "逐行补齐" + columns.join("、");
    }
    const key = landing ? landingBucket(row[0]) : row[0];
    if (seen.has(key)) return "合并重复项 " + row[0];
    seen.add(key);
    if (!landing) {
      if (!isValidIsoDate(row[5])) return "核验日期须为有效 YYYY-MM-DD";
      for (const i of [1, 2]) {
        if (/未知|待核实|未验证|未提供/.test(row[i + 2]) && row[i] !== "未知") return "缺少来源时将对应事实标为未知";
      }
    }
  }
  if (landing && !["首屏", "信任", "行动"].every(name => seen.has(name))) return "须分别核查首屏、信任、行动";
  if (!landing && seen.size < 2) return "至少比较两个不同维度";
}

function hasLabel(lower, label) {
  if (/^[A-Z]{2,4}$/.test(label)) {
    return new RegExp("(?<![a-z0-9])" + label + "(?![a-z0-9])", "i").test(lower);
  }
  return lower.includes(label.toLowerCase());
}

function weighted(scores, weights, min, max) {
  let total = 0;
  for (const [key, percent] of Object.entries(weights)) {
    const value = scores?.[key];
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error(key + " must be a number in [" + min + ", " + max + "]");
    }
    total += value * percent;
  }
  return total / 100;
}

export function scoreSelection(scores) {
  const total = weighted(scores, { demand: 20, competition: 15, profit: 20, launch: 15, platform: 10, supply: 10, compliance: 10 }, 1, 10);
  const e = scores.economics ?? {};
  if (typeof e !== "object" || Array.isArray(e)) throw Error("Expected economics object");
  const { contribution_margin: margin, max_cpa_at_target: limit, cpa, costsComplete } = e;
  if (costsComplete != null && typeof costsComplete !== "boolean") throw Error("Expected boolean costsComplete");
  for (const key of ["contribution_margin", "max_cpa_at_target", "cpa"]) {
    const value = e[key];
    if (value == null) continue;
    if (!Number.isFinite(value) || Math.round(value * 100) / 100 !== value || (key !== "contribution_margin" && value < 0)) {
      throw Error("Invalid amount in economics." + key);
    }
  }
  if (scores.compliance <= 2 || total < 6 || (margin != null && margin <= 0)
      || (cpa != null && ((margin != null && cpa > margin) || (limit != null && cpa > limit)))) {
    return { total, decision: "reject" };
  }
  if (margin != null && limit > margin) throw Error("max_cpa_at_target exceeds contribution_margin");
  // unit-econ floors an unattainable CPA ceiling at zero. A zero ceiling alone cannot prove feasibility.
  if (!costsComplete || margin == null || !limit || cpa == null || scores.profit <= 2) {
    return { total, decision: "candidate" };
  }
  return { total, decision: total > 7 && cpa < limit ? "first-batch" : "trial-order" };
}

export function scoreReview(market, compliance, scores) {
  if (!["domestic", "overseas"].includes(market)) throw new Error("Expected domestic or overseas market");
  if (typeof compliance !== "boolean") throw new Error("Expected boolean compliance result");
  const weights = market === "domestic" ? { brand: 30, originality: 30, conversion: 40 } : { brand: 40, originality: 30, conversion: 30 };
  const total = weighted(scores, weights, 0, 100);
  const severity = compliance ? (total < 70 ? "warn" : "pass") : "block";
  return { total, severity };
}

// Counts are unique people from one cohort. Costs and ceilings use minor currency units.
export function freeToolPilot({ started, completed, optedIn, qualified, cost, cap, mature, costsComplete }) {
  const counts = [started, completed, optedIn, qualified];
  if (!started || counts.some((n,i) => !Number.isSafeInteger(n) || n < 0 || (i && n > counts[i-1]))) {
    throw Error("Expected started >= completed >= optedIn >= qualified for one cohort");
  }
  if (!Number.isSafeInteger(cap) || cap <= 0) throw Error("Expected a positive cost ceiling");
  if (cost != null && (!Number.isSafeInteger(cost) || cost < 0)) throw Error("Invalid cost");
  const ready = mature === true && costsComplete === true && cost != null;
  const costPerQualified = ready && qualified ? cost / qualified : null;
  return { completionRate: completed / started, qualifiedRate: qualified / started, costPerQualified,
    decision: !ready ? "pending" : !qualified || costPerQualified > cap ? "stop" : "review",
    executionAuthorized: false };
}

export function promotionLimits(offer) {
  const amounts = ["normalMarginPct", "promoMarginPct", "incrementalRevenue", "giftCost", "orderMargin", "shippingSubsidy"];
  for (const key of amounts) {
    const value = offer?.[key];
    if (!Number.isFinite(value)) throw new Error("Expected numeric " + key);
    if (["giftCost", "shippingSubsidy"].includes(key) && value < 0) throw new Error(key + " cannot be negative");
  }
  const violations = [];
  if (offer.promoMarginPct * 100 < offer.normalMarginPct * 70) violations.push("promotion-margin");
  if (offer.giftCost * 100 > offer.incrementalRevenue * 30) violations.push("gift-cost");
  if (offer.shippingSubsidy * 100 > offer.orderMargin * 15) violations.push("shipping-subsidy");
  return { ok: !violations.length, violations };
}

// Older review.md files use this flat YAML record layout. Anything outside the
// supported findings syntax is rejected instead of treating an unreadable block as a pass.
export function readReviewDecision(content) {
  const heading = /^#{1,6}\s+(?:评审结论|review conclusion)\s*$/gim;
  const match = [...content.matchAll(heading)].at(-1);
  if (!match) throw new Error("Missing review conclusion heading (### 评审结论)");
  const body = content.slice(match.index + match[0].length).trimStart();
  const json = body.match(/^```json[ \t]*\r?\n([\s\S]*?)\r?\n```/i);
  if (json) return JSON.parse(json[1]);
  const yaml = body.replace(/^```ya?ml[^\n]*\n/i, "").split(/^\s*(?:```|━{3,}|#{1,3} )/m)[0];
  const round = Number(yaml.match(/^round:\s*(\d+)[ \t]*$/m)?.[1]);
  const verdict = yaml.match(/^verdict:\s*(pass|revise)[ \t]*$/m)?.[1];
  const header = yaml.match(/^findings:[ \t]*(\[\])?[ \t]*$/m);
  if (!header) throw new Error("Missing findings list in review conclusion");
  const findings = [];
  const records = yaml.slice(header.index + header[0].length).trimEnd();
  for (const line of records.split(/\r?\n/).filter(line => line.trim())) {
    const row = line.match(/^\s*(- )?(file|skill|severity|issue):[ \t]*(.+?)\s*$/);
    if (!row || header[1]) throw new Error("Invalid review finding line: " + line);
    if (row[1]) findings.push({});
    const finding = findings.at(-1);
    if (!finding || Object.hasOwn(finding, row[2])) throw new Error("Invalid or duplicate review finding field");
    finding[row[2]] = row[3].replace(/^(["'])(.*)\1$/, "$2");
  }
  return { round, verdict, findings };
}

export function reviewFeedback({ verdict, round, findings }) {
  if (!Number.isInteger(round) || round < 1 || round > 3) throw new Error("Expected review round 1–3");
  if (!Array.isArray(findings)) throw new Error("Expected findings list");
  const targets = new Map();
  for (const finding of findings) {
    const skill = ownerFor(finding.file);
    if (!skill) throw new Error("Unknown finding file: " + finding.file);
    if (finding.skill && skill !== finding.skill) throw new Error("Finding skill does not own " + finding.file);
    if (!["block", "warn"].includes(finding.severity)) throw new Error("Invalid finding severity");
    if (typeof finding.issue !== "string" || !finding.issue.trim()) throw new Error("Finding requires an issue");
    if (finding.severity === "warn") continue;
    if (!targets.has(finding.file)) targets.set(finding.file, { file: finding.file, skill, issues: [] });
    targets.get(finding.file).issues.push(finding.issue);
  }
  const expected = targets.size ? "revise" : "pass";
  if (expected !== verdict) throw new Error("Review verdict disagrees with blockers");
  const action = targets.size ? (round === 3 ? "manual" : "revise") : "continue";
  return { action, round, targets: [...targets.values()] };
}

// Inner file groups are alternatives. Each group must have at least one file.
function step(id, tier, name, dependencies = [], whenAny = [], groups) {
  const skill = "mc-" + name;
  const outputs = groups ?? [SKILLS[skill].files.map(file => file === "content/{平台}.md" ? "content/*.md" : file)];
  return { id, tier, skill, groups: outputs, dependencies, whenAny };
}

const light = [
  step(1, "Light", "orchestrate", [], [], [["brief.md"]]),
  step(2, "Light", "orchestrate", [1], [], [["strategy.md"]]),
  step(3, "Light", "orchestrate", [2], [], [["channel.md"]]),
];
const workflow = [
  step(1, "A", "brand"),
  step(2, "A", "monitor", [], ["competition"]),
  step(3, "A", "insight", [1]),
  step(4, "A", "research", [1]),
  step(5, "B", "selection", [4], ["physical"]),
  step(6, "B", "product", [4, 5], ["physical", "new-product"]),
  step(7, "B", "orchestrate", [1, 2, 3, 4, 5, 6], [], [["strategy.md"], ["channel.md"]]),
  step(8, "B", "content", [7]),
  step(9, "B", "kol", [7]),
  step(10, "B", "copy", [8]),
  step(11, "B", "poster", [10], ["poster"]),
  step(12, "C", "seo", [7]),
  step(13, "C", "geo", [7]),
  step(14, "C", "community", [7]),
  step(15, "C", "automation", [7]),
  step(16, "C", "retain", [14, 15], ["retention"]),
  step(17, "C", "livestream", [10], ["live"]),
  step(18, "C", "aigc", [10]),
  step(19, "C", "dtc", [10], ["overseas"]),
  step(20, "C", "review", [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]),
  step(21, "C", "analytics", [20]),
  step(22, "C", "report", [21]),
];
const conditions = [...new Set(workflow.flatMap(item => item.whenAny))];

export function campaignPlan({ tier, files = [], conditions: enabled = [], review }) {
  if (!["Light", "A", "B", "C"].includes(tier)) throw new Error("Unknown campaign tier: " + tier);
  if (!Array.isArray(files) || !files.every(file => typeof file === "string")) throw new Error("Expected campaign-relative filenames");
  if (!Array.isArray(enabled) || !enabled.every(flag => conditions.includes(flag))) throw new Error("Unknown campaign condition");
  const steps = tier === "Light" ? light : workflow.filter(item => item.tier <= tier);
  const found = new Set(files);
  if (files.some(file => /^content\/[^./][^/]*\.md$/.test(file))) found.add("content/*.md");
  const done = new Set();
  const ready = [];
  for (const item of steps) {
    if (item.whenAny.length && !item.whenAny.some(flag => enabled.includes(flag))) {
      done.add(item.id);
      continue;
    }
    const missing = item.groups.filter(group => !group.some(file => found.has(file)));
    if (!item.dependencies.every(id => done.has(id))) continue;
    if (item.id === 20 && !missing.length) {
      if (!review) {
        ready.push({ id: 20, skill: "mc-review", missing: [["### 评审结论"]] });
        continue;
      }
      const feedback = reviewFeedback(review);
      if (feedback.action !== "continue") return { ready: [], complete: false, feedback };
    }
    if (missing.length) ready.push({ id: item.id, skill: item.skill, missing });
    else done.add(item.id);
  }
  return { ready, complete: done.size === steps.length };
}

function filesInCampaign(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = entries.filter(entry => entry.isFile()).map(entry => entry.name);
  if (entries.some(entry => entry.name === "content" && entry.isDirectory())) {
    for (const entry of readdirSync(join(dir, "content"), { withFileTypes: true })) {
      if (entry.isFile()) files.push("content/" + entry.name);
    }
  }
  return files;
}

// A removed ID is still a valid lookup: its visible references must now fail the gate.
export async function recheckResearch(directory, ids) {
  if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === "string" && /^E\d+$/.test(id))) {
    throw new Error("Expected one or more claim IDs, e.g. E1 E2");
  }
  const dir = resolve(directory);
  for (const path of [dirname(dir), dir]) {
    if (!lstatSync(path).isDirectory()) throw new Error("Invalid or linked campaign directory: " + path);
  }
  // check-deliverable imports our mode definitions. Load the gate after module initialization.
  const { checkDeliverable } = await import("./check-deliverable.mjs");
  const changed = new Set(ids);
  const affected = [];
  const needsReview = [];
  for (const file of researchConsumers) {
    const path = join(dir, file);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile()) throw new Error("Invalid or linked campaign file: " + file);
    const content = readFileSync(path, "utf8");
    const cited = new Set();
    for (const [, id] of visibleProse(content).matchAll(/\[(E\d+)\]/g)) {
      if (changed.has(id)) cited.add(id);
    }
    if (!cited.size) continue;
    const { ok, blockers, decision } = checkDeliverable(content, file, { directory: dir });
    affected.push({ file, ids: [...cited], ok, blockers, ...(decision && { decision }) });
    if (decision?.ok === false) needsReview.push(file);
  }
  return { ok: affected.every(item => item.ok), affected, needsReview };
}

const usage = [
  "node scripts/skill-requirements.mjs plan <campaign-directory> <Light|A|B|C> [conditions...]",
  "  conditions (select from brief): " + conditions.join(", "),
  "node scripts/skill-requirements.mjs recheck <campaign-directory> E1 [E2 ...]",
  "node scripts/skill-requirements.mjs selection <scores.json>",
  "  {demand, competition, profit, launch, platform, supply, compliance}: each 1–10",
  "  Include economics: {contribution_margin, max_cpa_at_target, cpa, costsComplete:true} for purchase recommendations.",
  "node scripts/skill-requirements.mjs free-tool <pilot.json>",
  "node scripts/skill-requirements.mjs promotion <offer.json>",
  "  {normalMarginPct, promoMarginPct, incrementalRevenue, giftCost, orderMargin, shippingSubsidy}",
  "node scripts/skill-requirements.mjs review <review.json>",
  "  {market: domestic|overseas, compliance: boolean, scores: {brand, originality, conversion}}: scores 0–100",
].join("\n");

async function runCli() {
  const [command, path, ...args] = process.argv.slice(2);
  const [tier, ...flags] = args;
  try {
    if (!path || command === "--help") {
      console.log(usage);
      if (command !== "--help") process.exitCode = 1;
    } else if (command === "recheck") {
      const result = await recheckResearch(path, args);
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    } else if (command === "plan") {
      const files = filesInCampaign(path);
      const invalid = [];
      // Recheck submitted strategy and channel drafts against the current ledger.
      // Import only in CLI mode: check-deliverable uses this module's mode definitions.
      if (tier !== "A") {
        const { checkDeliverable } = await import("./check-deliverable.mjs");
        for (const name of ["strategy.md", "channel.md"]) {
          if (!files.includes(name)) continue;
          const content = readFileSync(join(path, name), "utf8");
          const result = checkDeliverable(content, name, { directory: path });
          if (!result.ok) {
            invalid.push({ file: name, issues: result.blockers.map(b => b.detail) });
            files.splice(files.indexOf(name), 1);
          }
        }
      }
      // A resumed 2.0 campaign must not treat a partial draft as completed research.
      if (tier !== "Light" && files.includes("research.md") && existsSync(join(path, "research"))) {
        const level = readResearchData(path, "queries").level;
        const text = readFileSync(join(path, "research.md"), "utf8");
        const issues = [...checkSkillRequirements(text, "mc-research", level), ...researchBlockers(text, "research.md", level, path)];
        if (issues.length) {
          invalid.push({ file: "research.md", issues: issues.map(i => i.detail ?? i.field) });
          files.splice(files.indexOf("research.md"), 1);
        }
      }
      let review;
      if (tier === "C" && files.includes("review.md")) {
        const document = readFileSync(join(path, "review.md"), "utf8");
        if (/^#{1,6}\s+(?:评审结论|review conclusion)\s*$/mi.test(document)) review = readReviewDecision(document);
      }
      console.log(JSON.stringify({ ...campaignPlan({ tier, files, conditions: flags, review }), invalid }, null, 2));
    } else if (["selection", "review", "promotion", "free-tool"].includes(command) && tier === undefined) {
      const data = JSON.parse(readFileSync(path, "utf8"));
      const compute = {
        selection: scoreSelection,
        promotion: promotionLimits,
        "free-tool": freeToolPilot,
        review: input => scoreReview(input.market, input.compliance, input.scores),
      };
      const result = compute[command](data);
      console.log(JSON.stringify(result));
    } else throw new Error(usage);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

if (isMain(import.meta.url)) runCli();
