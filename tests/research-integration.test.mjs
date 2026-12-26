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
