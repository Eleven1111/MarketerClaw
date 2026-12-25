import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { requirementsFor, checkSkillRequirements, scoreSelection, scoreReview } from "../scripts/skill-requirements.mjs";

test("every installed skill exposes a callable mode and every tool exists in the installation", () => {
  const ids = "aigc analytics automation brand cmo community content copy diagnose dtc geo insight kol livestream memory monitor orchestrate poster product report research retain review selection seo".split(" ");
  for (const id of ids) {
    const modes = requirementsFor("mc-" + id);
    assert.ok(Object.keys(modes).length > 0, id);
    for (const { fields, tools } of Object.values(modes)) {
      assert.ok(Array.isArray(fields), id);
      for (const tool of tools) {
        assert.ok(existsSync(new URL("../scripts/" + tool.split(" ")[0], import.meta.url)), tool);
      }
    }
  }
});

test("a targeted insight does not inherit the full report's counterexample table", () => {
  assert.deepEqual(checkSkillRequirements("一个具体例外。", "mc-insight"), []);
  const missing = checkSkillRequirements("群体焦虑集中在通勤。", "mc-insight", "full");
  assert.ok(missing.some(item => item.field === "反共识检验"));
});

test("channel coverage supports translated labels and ignores blank template examples", () => {
  const content = [
    "# Channel plan", "Primary channel: email, three sends across launch week.",
    "Secondary channel: shop home.", "Creator strategy: customer interviews.",
    "Paid media: none in the first week.", "Brief constraints: two staff.",
    "```md", "Monitoring: see template.", "```",
  ].join("\n");
  const warnings = checkSkillRequirements(content, "mc-orchestrate", "channel");
  assert.deepEqual(warnings.map(w => w.field), ["监测"]);
  assert.deepEqual(checkSkillRequirements(content + "\nMonitoring: check orders daily.", "mc-orchestrate", "channel"), []);
  assert.throws(() => checkSkillRequirements(content, "mc-orchestrate", "typo"), /mode/i);
});

const economics = { contribution_margin: 34, max_cpa_at_target: 26, cpa: 20, costsComplete: true };

test("selection never turns incomplete costs or a weak profit score into a purchase", () => {
  const scores = { demand: 10, competition: 10, profit: 10, launch: 10, platform: 10, supply: 10, compliance: 10 };
  assert.deepEqual(scoreSelection({ ...scores, profit: 1 }), { total: 8.2, decision: "candidate" });
  assert.equal(scoreSelection({ ...scores, profit: 2, economics }).decision, "candidate");
  assert.equal(scoreSelection(scores).decision, "candidate");
  for (const key of Object.keys(economics)) {
    const partial = { ...economics, [key]: null };
    assert.equal(scoreSelection({ ...scores, economics: partial }).decision, "candidate", key);
  }
  const decide = changes => scoreSelection({ ...scores, economics: { ...economics, ...changes } }).decision;
  assert.equal(decide({ costsComplete: false }), "candidate");
  assert.equal(decide({ contribution_margin: -1, cpa: null }), "reject");
  assert.equal(decide({ contribution_margin: 19, max_cpa_at_target: null }), "reject");
  assert.equal(decide({ cpa: 26.01 }), "reject");
  assert.equal(decide({ cpa: 26 }), "trial-order");
  assert.equal(decide({ cpa: 25.99 }), "first-batch");
  assert.equal(decide({ cpa: 0, max_cpa_at_target: 0 }), "candidate");
  assert.throws(() => decide({ cpa: -1 }), /cpa/);
  assert.throws(() => decide({ cpa: "20" }), /cpa/);
  assert.throws(() => decide({ costsComplete: "false" }), /costsComplete/);
  assert.throws(() => decide({ max_cpa_at_target: 35 }), /max_cpa_at_target/);
});

test("selection honors its compliance veto and 6/7 boundaries before recommending first-batch tests", () => {
  const scores = { demand: 7, competition: 7, profit: 7, launch: 7, platform: 7, supply: 7, compliance: 7 };
  assert.deepEqual(scoreSelection({ ...scores, economics }), { total: 7, decision: "trial-order" });
  assert.equal(scoreSelection({ ...scores, profit: 8, economics }).decision, "first-batch");
  for (const score of [5, 6]) {
    const all = Object.fromEntries(Object.keys(scores).map(key => [key, score]));
    assert.equal(scoreSelection({ ...all, economics }).decision, score === 6 ? "trial-order" : "reject");
  }
  assert.equal(scoreSelection({ ...scores, compliance: 2 }).decision, "reject");
  assert.equal(scoreSelection({ ...scores, economics, compliance: 2 }).decision, "reject");
  assert.throws(() => scoreSelection({ ...scores, profit: "7" }), /profit/);
  assert.throws(() => scoreSelection({}), /demand/);
});

test("review weights differ by market and compliance can block a perfect creative score", () => {
  const scores = { brand: 100, originality: 70, conversion: 50 };
  assert.deepEqual(scoreReview("domestic", true, scores), { total: 71, severity: "pass" });
  assert.deepEqual(scoreReview("overseas", true, scores), { total: 76, severity: "pass" });
  assert.deepEqual(scoreReview("overseas", false, { brand: 100, originality: 100, conversion: 100 }), { total: 100, severity: "block" });
  assert.equal(scoreReview("domestic", true, { brand: 69, originality: 69, conversion: 69 }).severity, "warn");
  assert.throws(() => scoreReview("domestic", "false", scores), /compliance/i);
  assert.throws(() => scoreReview("unknown", true, scores), /market/i);
});

test("stateless campaign planning skips inapplicable branches and requires both strategy files", async () => {
  const { campaignPlan } = await import("../scripts/skill-requirements.mjs");
  const files = ["brand.md", "insight.md", "research.md", "strategy.md"];
  const options = { tier: "B", files, conditions: [] };
  const first = campaignPlan(options);
  assert.deepEqual(first.ready.map(step => step.id), [7]);
  assert.deepEqual(first.ready[0].missing, [["channel.md"]]);
  assert.deepEqual(campaignPlan({ ...options, files: [...files, "channel.md"] }).ready.map(s => s.id), [8, 9]);
  assert.deepEqual(campaignPlan({ ...options, conditions: ["physical"] }).ready.map(s => s.id), [5]);
  assert.deepEqual(campaignPlan({ ...options, conditions: ["new-product"] }).ready.map(s => s.id), [6]);
  assert.deepEqual(campaignPlan({ tier: "Light", files: [], conditions: [] }).ready[0].missing, [["brief.md"]]);
  assert.throws(() => campaignPlan({ tier: "X", files, conditions: [] }), /tier/i);
});

test("alternative HTML/markdown and nested content count as deliverables, an empty content dir does not", async () => {
  const { campaignPlan } = await import("../scripts/skill-requirements.mjs");
  const files = ["brand.md", "insight.md", "research.md", "strategy.md", "channel.md", "copy.md", "kol.md", "poster.html"];
  const options = { tier: "B", conditions: ["poster"], files };
  assert.deepEqual(campaignPlan(options).ready.map(s => s.id), [8]);
  assert.deepEqual(campaignPlan({ ...options, files: [...files, "content/", "content/.draft.md", "content/deeper/file.md"] }).ready.map(s => s.id), [8]);
  assert.equal(campaignPlan({ ...options, files: [...files, "content/抖音.md"] }).complete, true);
});

test("feedback authorizes only the producer of each blocked file, stopping on round three", async () => {
  const { reviewFeedback } = await import("../scripts/skill-requirements.mjs");
  const finding = { file: "copy.md", skill: "mc-copy", severity: "block", issue: "缺少真实来源" };
  const decision = { verdict: "revise", round: 1, findings: [finding, { file: "poster.md", severity: "warn", issue: "留白不足" }] };
  assert.deepEqual(reviewFeedback(decision), { action: "revise", round: 1, targets: [{ file: "copy.md", skill: "mc-copy", issues: ["缺少真实来源"] }] });
  assert.equal(reviewFeedback({ ...decision, round: 3 }).action, "manual");
  assert.throws(() => reviewFeedback({ ...decision, verdict: "pass" }), /verdict/);
  assert.throws(() => reviewFeedback({ ...decision, findings: [{ ...finding, file: "../copy.md" }] }), /file/);
  assert.throws(() => reviewFeedback({ ...decision, findings: [{ ...finding, skill: "mc-brand" }] }), /skill/);
  assert.deepEqual(reviewFeedback({ verdict: "pass", round: 1, findings: [] }), { action: "continue", round: 1, targets: [] });
});

test("versioned review conclusions load from a previous-run YAML footer or a JSON footer", async () => {
  const { readReviewDecision } = await import("../scripts/skill-requirements.mjs");
  const data = { round: 2, verdict: "revise", findings: [{ file: "content/抖音.md", skill: "mc-content", severity: "block", issue: "未给来源" }] };
  const yaml = '### 评审结论\n```yaml\nverdict: revise\nround: 2\nscores:\n  - file: content/抖音.md\n    加权总分: 81\nfindings:\n  - file: content/抖音.md\n    skill: mc-content\n    severity: block\n    issue: "未给来源"\n```';
  const json = '### 评审结论\n```json\n' + JSON.stringify(data) + '\n```';
  assert.deepEqual(readReviewDecision(yaml), data);
  assert.deepEqual(readReviewDecision(json), data);
  assert.throws(() => readReviewDecision("verdict: pass\nround: 2"), /conclusion/);
});

test("an existing blocked review prevents downstream campaign completion even if analytics already exists", async () => {
  const { campaignPlan } = await import("../scripts/skill-requirements.mjs");
  const files = "brand insight research strategy channel copy kol seo geo community automation aigc review analytics report".split(" ").map(name => name + ".md");
  files.push("content/x.md");
  const review = { round: 3, verdict: "revise", findings: [{ file: "copy.md", severity: "block", issue: "来源" }] };
  const result = campaignPlan({ tier: "C", files, review });
  assert.equal(result.complete, false);
  assert.equal(result.feedback.action, "manual");
  assert.deepEqual(result.ready, []);
});

test("retention promotions meet the 70% margin, 30% gift and 15% shipping thresholds inclusively", async () => {
  const { promotionLimits } = await import("../scripts/skill-requirements.mjs");
  const offer = { normalMarginPct: 40, promoMarginPct: 28, incrementalRevenue: 100, giftCost: 30, orderMargin: 100, shippingSubsidy: 15 };
  assert.deepEqual(promotionLimits(offer), { ok: true, violations: [] });
  assert.deepEqual(promotionLimits({ ...offer, promoMarginPct: 27, giftCost: 31, shippingSubsidy: 16 }).violations,
    ["promotion-margin", "gift-cost", "shipping-subsidy"]);
  assert.deepEqual(promotionLimits({ ...offer, promoMarginPct: -4 }).violations, ["promotion-margin"]);
  assert.throws(() => promotionLimits({ ...offer, giftCost: -1 }), /giftCost/);
});

test("landing auditTable accepts semantic headers/buckets and rejects numeric fillers", async () => {
  const { checkSkillRequirements } = await import("../scripts/skill-requirements.mjs");
  const base = "流量承诺：包邮次日达\n主指标：支付完成率\n";
  const good = base + [
    "| 页面模块 | 证据 | 阻力假设 | 改动建议 | 指标 |",
    "| --- | --- | --- | --- | --- |",
    "| 首屏 Hero | 首屏未见地区 | 担心不可达 | 标注配送范围 | 运费查询率 |",
    "| 信任保障 | 售后在页尾 | 担心退换难 | 价格旁链规则 | 支付完成率 |",
    "| 行动 CTA | 按钮写下一步 | 怕立刻扣款 | 改成核对订单 | 核对到达率 |",
  ].join("\n");
  assert.deepEqual(checkSkillRequirements(good, "mc-dtc", "landing"), []);
  const filler = base + [
    "| 模块 | 可见证据 | 阻力假设 | 单项改动 | 验证指标 |",
    "| --- | --- | --- | --- | --- |",
    "| 首屏 | 1 | 2 | 3 | 4 |",
    "| 信任 | 1 | 2 | 3 | 4 |",
    "| 行动 | 1 | 2 | 3 | 4 |",
  ].join("\n");
  assert.ok(checkSkillRequirements(filler, "mc-dtc", "landing").length > 0);
});

test("plan CLI surfaces invalid existing deliverables in invalid[]", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "mc-plan-"));
  try {
    writeFileSync(join(dir, "brief.md"), "brief");
    writeFileSync(join(dir, "strategy.md"), "核心传播主张 待填");
    const run = spawnSync(process.execPath, ["scripts/skill-requirements.mjs", "plan", dir, "Light"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout);
    assert.ok(out.ready.some(step => step.missing.flat().includes("strategy.md")));
    assert.ok(out.invalid.some(item => item.file === "strategy.md"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
