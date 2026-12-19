import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { initResearch, dimensions } from "../scripts/research.mjs";
import { validateResearchEvidence } from "../scripts/research-gate.mjs";
import { finishDelivery } from "../scripts/skill-contract.mjs";

const sources = ["a", "b"].map(id => ({ id, origin: id, locator: "https://example.org/" + id, date: "2026-01-01", summary: "商品页标价" }));
const claim = { id: "E1", statement: "商品存在付费版", grade: "C", sources: ["a"], counter: "未见成交记录" };
const report = "行业趋势、人群搜索、机会与风险、反例。标价 $15 [E1]。";
const query = { channel: "shop", query: "模板 付费", round: 1, dimensions, sources: ["a"], finding: "商品存在付费版" };

function setup(t, level) {
  const base = mkdtempSync(join(tmpdir(), "mc-gate-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const dir = join(base, "campaigns", "demo");
  const { path } = initResearch(dir, level);
  const save = (name, data) => writeFileSync(join(path, name + ".json"), JSON.stringify(data));
  save("sources", sources);
  save("evidence", { claims: [claim] });
  save("queries", { level, queries: [{ ...query, dimensions: ["需求"] }] });
  return { base, dir, save, finish: text => finishDelivery("mc-research", join(dir, "research.md"), text, level) };
}

test("research enforces source independence, counterevidence and decision limits", () => {
  const check = (changes, src = sources) => validateResearchEvidence(src, { claims: [{ ...claim, ...changes }] });
  assert.throws(() => check({ use: "ranking" }), /A\/B/);
  assert.throws(() => check({ sources: ["x"] }), /unknown source/);
  assert.throws(() => check({ counter: "" }), /counterevidence/);
  assert.throws(() => check({ grade: "B", sources: ["a", "b"] }, sources.map(s => ({ ...s, origin: "publisher" }))), /independent/);
  assert.equal(check({ grade: "B", sources: ["a", "b"], use: "ranking" }).originCount, 2);
  assert.throws(() => validateResearchEvidence(sources, { claims: [claim], rows: [{ id: "n", metric: "market-size", value: 1 }] }), /independent/);
});

test("quick research verifies visible links and provenance, downstream inherits weak grades", t => {
  const { finish, dir, save } = setup(t, "quick");
  assert.equal(finish(report).ok, true);
  for (const text of ["机会 [E2]", "机会 <!-- [E1] -->", "机会\n~~~\n[E1]\n~~~", report + "\n市场规模 500 亿元"]) {
    assert.equal(finish(text).ok, false, text);
  }
  save("evidence", { claims: [{ ...claim, sources: ["b"] }] });
  assert.equal(finish(report).ok, false);
  save("evidence", { claims: [{ ...claim, grade: "D" }] });
  assert.equal(finish(report).ok, false);
  assert.equal(finish("[推断] " + report).ok, true);
  const selection = text => finishDelivery("mc-selection", join(dir, "selection.md"), text);
  assert.equal(selection("优先卖模板 [E1]").ok, false);
  assert.equal(selection("[推断] 优先测试模板 [E1]").ok, true);
});

test("finish selects standard in the supplied workspace and requires completed search", t => {
  const { base, dir, save } = setup(t, "standard");
  const file = join(dir, "research.md");
  writeFileSync(file, report);
  const run = () => spawnSync(process.execPath, ["scripts/skill-contract.mjs", "--finish", "mc-research", "campaigns/demo/research.md", "--workspace", base], { encoding: "utf8" });
  assert.equal(run().status, 1);
  save("queries", { level: "standard", queries: [query, { ...query, query: "模板 免费", round: 2 }] });
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).warnings.citations.length, 0);
});

test("deep gaps require explicit downgraded conclusions, keyword stuffing alone fails", t => {
  const { save, finish } = setup(t, "deep");
  save("queries", { level: "deep", queries: [1,2,3,4].map(round => ({ ...query, round, query: "模板 " + round })) });
  assert.equal(finish(report).ok, false);
  assert.equal(finish(report + "证据不足，待验证。").ok, true);
  assert.equal(finishDelivery("mc-research", "campaigns/empty/research.md", "行业趋势、人群搜索、机会与风险、反例。市场规模 500 亿元。", "full").ok, false);
  assert.equal(finishDelivery("mc-monitor", "campaigns/empty/compete.md", "竞品威胁与价值曲线", "competitor").ok, false);
});

test("an explicit early stop under budget requires a visible limitation", t => {
  const { finish, save } = setup(t, "standard");
  save("queries", { level: "standard", queries: [query, { ...query, query: "退款", round: 2 }], stopReason: "未公开实付" });
  assert.equal(finish(report).ok, false);
  assert.equal(finish(report + "证据不足，待验证。").ok, true);
});

test("campaign resume does not advance beyond an unverified research draft", t => {
  const { dir, finish } = setup(t, "quick");
  writeFileSync(join(dir,"brand.md"), "brand");
  writeFileSync(join(dir,"research.md"), "机会");
  const plan = spawnSync(process.execPath, ["scripts/skill-requirements.mjs", "plan", dir, "A"], {encoding:"utf8"});
  assert.equal(plan.status,0,plan.stderr);
  assert.ok(JSON.parse(plan.stdout).ready.some(step => step.skill === "mc-research"));
  assert.equal(finish(report + "\n售价 59 元 [1]").ok, false);
  assert.throws(() => validateResearchEvidence([...sources,{...sources[0], id:"c",locator:sources[0].locator+"?utm_source=test"}],{claims:[claim]}), /Repeated source/);
});
