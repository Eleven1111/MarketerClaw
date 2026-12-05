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

test("selection honors its compliance veto and 6/7 boundaries before recommending first-batch tests", () => {
  const scores = { demand: 7, competition: 7, profit: 7, launch: 7, platform: 7, supply: 7, compliance: 7 };
  assert.deepEqual(scoreSelection(scores), { total: 7, decision: "trial-order" });
  assert.equal(scoreSelection({ ...scores, profit: 8 }).decision, "first-batch");
  for (const score of [5, 6]) {
    const all = Object.fromEntries(Object.keys(scores).map(key => [key, score]));
    assert.equal(scoreSelection(all).decision, score === 6 ? "trial-order" : "reject");
  }
  assert.equal(scoreSelection({ ...scores, compliance: 2 }).decision, "reject");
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
