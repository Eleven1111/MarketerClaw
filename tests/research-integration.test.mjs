import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { campaignContext } from "../scripts/campaign-context.mjs";
import { dispatchRequest } from "../scripts/skill-registry.mjs";
import { finishDelivery } from "../scripts/skill-contract.mjs";
import { initResearch } from "../scripts/research.mjs";
import { checkSkillRequirements } from "../scripts/skill-requirements.mjs";

test("research intent follows the ten routing examples, including both Chinese deep phrasings", () => {
  for (const [query, skill, level] of [
    ["/mc-research 深入研究日本通勤杯，值不值得做？", "mc-research", "deep"],
    ["/mc-research 深度调研日本通勤杯，值不值得做？", "mc-research", "deep"],
    ["深入研究日本通勤杯，值不值得做？", "mc-research", "deep"],
    ["快速调研日本市场进入机会", "mc-research", "quick"],
    ["只做选品，不要深度调研", "mc-selection"],
    ["做一下深度学习行业分析", "mc-research", "quick"],
    ["不要做市场调研，只写文案", "mc-copy"],
    ["/mc-research --mode standard 市场进入", "mc-research", "standard"],
    ["/mc-research full", "mc-research", "deep"],
    ["市场进入与竞品分析", "mc-cmo", "deep"],
  ]) {
    assert.deepEqual(dispatchRequest(query), {
      entry: query.startsWith("/") ? skill : "mc-cmo", skill, ...(level && { researchLevel: level }),
    }, query);
  }
});

test("深入研究 respects explicit budgets, negation, multiple owners and non-market requests", () => {
  for (const [query, skill, level] of [
    ["/mc-research 深入研究这个产品", "mc-research", "deep"],
    ["帮我深入研究日本通勤杯市场", "mc-research", "deep"],
    ["通勤杯值得做吗？请深入研究一下", "mc-research", "deep"],
    ["深入研究中文模板的付费意愿", "mc-research", "deep"],
    ["深入研究开源模板有没有商业价值", "mc-research", "deep"],
    ["深入研究通勤杯赛道，做竞品分析", "mc-cmo", "deep"],
    ["深入研究日本通勤杯，值不值得做？再写文案", "mc-cmo", "deep"],
    ["/mc-copy 深入研究日本市场后写文案", "mc-copy"],
    ["/mc-research --mode=quick 深入研究日本市场", "mc-research", "quick"],
    ["深入研究日本市场，研究档位 standard", "mc-research", "standard"],
    ["深入研究日本市场 --mode exhaustive", "mc-research", "exhaustive"],
    ["市场调研，不用深入研究", "mc-research", "quick"],
    ["市场调研，不做复杂的深入研究", "mc-research", "quick"],
    ["只做选品，不要深入研究市场", "mc-selection"],
    ["别深入研究，写文案", "mc-copy"],
    ["不要深入研究日本市场，只做竞品分析", "mc-monitor"],
    ["不要深入研究通勤杯的市场机会，只做选品", "mc-selection"],
    ["只做选品，不深入研究市场", "mc-selection"],
    ["深入研究 Node.js 事件循环", "mc-cmo"],
    ["深入研究编译器是否值得做缓存优化", "mc-cmo"],
    ["深入研究深度学习的原理，不要市场调研", "mc-cmo"],
    ["深入研究缓存优化，再写文案", "mc-copy"],
    ["深入研究算法，选品", "mc-selection"],
    ["深入研究", "mc-cmo"],
  ]) {
    const route = dispatchRequest(query);
    assert.equal(route.skill, skill, query);
    assert.equal(route.researchLevel, level, query);
  }
});

test("research budgets follow intent without overriding explicit skills or forcing selection deep", () => {
  for (const [query, level] of [["市场调研", "quick"], ["选品", undefined], ["市场进入", "deep"], ["/mc-research 快速选品", "quick"], ["/mc-research 标准调研", "standard"], ["穷尽市场调研", "exhaustive"]]) {
    assert.equal(dispatchRequest(query).researchLevel, level, query);
    if (level) assert.ok(checkSkillRequirements("", "mc-research", level).length);
  }
  assert.equal(dispatchRequest("/mc-copy 选品").researchLevel, undefined);
});

test("selection, strategy and other consumers discover evidence across campaigns safely", t => {
  const workspace = mkdtempSync(join(tmpdir(), "mc-context-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const dir = join(workspace, "campaigns/test");
  mkdirSync(join(dir, "research"), {recursive:true});
  const files = ["research.md", "compete.md", "research/evidence.json", "research/sources.json"];
  for (const file of files) writeFileSync(join(dir,file), "");
  const inputs = id => campaignContext(id, {workspace,slug:"test"}).upstream;
  for (const id of ["mc-selection","mc-orchestrate"]) {
    for (const file of files) assert.ok(inputs(id).includes("campaigns/test/" + file));
  }
  assert.ok(inputs("mc-copy").includes("campaigns/test/research/evidence.json"));
  symlinkSync(dir, join(dir, "research/gaps.md"));
  assert.throws(() => inputs("mc-selection"), /linked/);
});

test("explicit and negated research levels override topic hints", () => {
  for (const [request, level] of [
    ["/mc-research full", "deep"],
    ["/mc-research --mode full 快速了解市场", "deep"],
    ["不要做复杂的全面尽调，只要快扫", "quick"],
    ["市场进入，不要做复杂的全面尽调，只要快扫", "quick"],
    ["市场进入 --mode standard", "standard"],
    ["市场调研，不做复杂的深度调研", "quick"],
  ]) assert.equal(dispatchRequest(request).researchLevel, level, request);
  for (const [request, expected] of [
    ["帮我调研深度清洁面膜的市场机会", "deep"],
    ["帮我调研深度清洁面膜的市场", "quick"],
    ["full-stack 开发者工具市场调研", "quick"],
    ["iPhone standard 版配件选品", undefined],
    ["快速消费品赛道进入与市场进入评估", "deep"],
    ["不要做冗长的完整报告，简单做个市场调研", "quick"],
    ["市场调研，不要做复杂的深度市场调研", "quick"],
    ["不要做复杂的深度市场调研", undefined],
  ]) assert.equal(dispatchRequest(request).researchLevel, expected, request);
});

test("implicit research finish enforces quick fields, brief level and then ledger level", t => {
  const workspace = mkdtempSync(join(tmpdir(), "mc-research-finish-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const dir = join(workspace, "campaigns/demo");
  mkdirSync(dir, { recursive: true });
  const finish = (text, mode) => finishDelivery("mc-research", join(dir, "research.md"), text, mode);
  assert.equal(finish("正文").ok, false);
  assert.equal(finish("机会").ok, true);
  writeFileSync(join(dir, "brief.md"), "> 研究档位 deep\n");
  assert.ok(finish("机会").blockers.some(b => b.type === "mode-field" && b.detail.includes("deep")));
  assert.equal(finish("机会", "quick").ok, true);
  initResearch(dir, "standard");
  assert.ok(finish("机会").blockers.some(b => b.type === "mode-field" && b.detail.includes("standard")));
});
