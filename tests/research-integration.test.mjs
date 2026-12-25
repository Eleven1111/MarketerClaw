import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { campaignContext } from "../scripts/campaign-context.mjs";
import { dispatchRequest } from "../scripts/skill-registry.mjs";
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
