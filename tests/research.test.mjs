import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dimensions, initResearch, researchStatus } from "../scripts/research.mjs";

function workspace(t) {
  const path = mkdtempSync(join(tmpdir(), "mc-research-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
const source = { id: "s1", locator: "https://example.org" };
const query = { query: "工具怎么选", channel: "论坛", finding: "用户提出替代方案", sources: ["s1"], dimensions, round: 1 };
const write = (path, name, value) => writeFileSync(join(path, "research", name + ".json"), JSON.stringify(value));

test("init via CLI expands topic, preserves prior files, and only credits rechecked history", t => {
  const old = workspace(t);
  const path = join(old, "current");
  const cli = fileURLToPath(new URL("../scripts/research.mjs", import.meta.url));
  writeFileSync(join(old, "research.md"), "[a](https://example.org) [b](https://example.org)");
  execFileSync(process.execPath, [cli, "init", path, "quick", "--reuse", old, "--topic", "笔记"]);
  assert.match(readFileSync(join(path, "research/plan.md"), "utf8"), /笔记 免费替代/);
  const initial = JSON.parse(execFileSync(process.execPath, [cli, "status", path]));
  assert.deepEqual(initial.pendingHistory, [source.locator]);
  assert.equal(initial.sourceCount, 0);
  write(path, "sources", [source]);
  write(path, "queries", { level: "quick", queries: [{ ...query, dimensions: ["替代"] }] });
  assert.deepEqual(initResearch(path, "quick").created, []);
  assert.throws(() => initResearch(path, "deep"), /level/);
  assert.deepEqual(researchStatus(path).pendingHistory, []);
  assert.equal(researchStatus(path).reason, "budget");
  const next = join(old, "next");
  initResearch(next, "standard", path);
  assert.deepEqual(researchStatus(next).pendingHistory, [source.locator]);
});

test("init defaults to quick, resumes stored levels and normalizes legacy full", t => {
  const dir = workspace(t);
  assert.equal(initResearch(dir).level, "quick");
  const next = join(dir, "next");
  assert.equal(initResearch(next, "full").level, "deep");
  assert.equal(initResearch(next).level, "deep");
});

test("coverage is based on sourced findings or explicit gaps, saturation on new locators", t => {
  const dir = workspace(t);
  initResearch(dir, "standard");
  write(dir, "sources", [source]);
  const log = { level: "standard", queries: [{ ...query, dimensions: dimensions.slice(1, 4) }] };
  write(dir, "queries", log);
  assert.equal(researchStatus(dir).action, "continue");
  log.queries.push({ ...query, round: 2, sources: [] });
  write(dir, "queries", log);
  assert.ok(researchStatus(dir).missing.includes("规模"));
  assert.equal(researchStatus(dir).action, "continue");
  write(dir, "queries", { ...log, gaps: { 结构: "缺细分数据" } });
  assert.equal(researchStatus(dir).action, "continue");
  write(dir, "queries", { ...log, gaps: { 规模: "无交易记录" } });
  const result = researchStatus(dir);
  assert.deepEqual(result.gains, [1, 0]);
  assert.equal(result.reason, "saturated");
  assert.ok(result.belowTarget);
  for (const invalid of [{ round: 2 }, { dimensions: ["bogus"] }, { sources: ["unknown"] }, { finding: "" }]) {
    write(dir, "queries", { level: "standard", queries: [{ ...query, ...invalid }] });
    assert.throws(() => researchStatus(dir), /Invalid query/);
  }
});

test("deep and exhaustive enforce minimum rounds and report early stop rationale", t => {
  for (const [level, min] of [["deep", 4], ["exhaustive", 6]]) {
    const dir = workspace(t);
    initResearch(dir, level);
    const sources = Array.from({ length: min }, (_, i) => ({ id: "s" + i, locator: source.locator + "/" + i }));
    write(dir, "sources", sources);
    const queries = sources.map(({ id }, i) => ({ ...query, sources: [id], round: i + 1 }));
    const stopReason = "公开目录已经穷尽";
    write(dir, "queries", { level, queries: queries.slice(0, -1), stopReason });
    assert.equal(researchStatus(dir).action, "continue");
    write(dir, "queries", { level, queries });
    assert.equal(researchStatus(dir).action, "continue");
    write(dir, "queries", { level, queries, stopReason });
    assert.equal(researchStatus(dir).reason, stopReason);
  }
});

test("CSV clusters deduplicate samples and trace sources, including quoted commas", t => {
  const dir = workspace(t);
  initResearch(dir);
  write(dir, "sources", [source]);
  const append = (name, text) => writeFileSync(join(dir, "research", name + ".csv"), text, { flag: "a" });
  append("voc", 's1,CRM,购买者,"slow, costly",a,b,c,d,e\ns1,crm,购买者,"slow, costly",a,b,c,d,e\n');
  append("competitors", "s1,CRM,productA,CN,x,1,CNY,unknown\ns1,crm,productB,CN,x,1,CNY,unknown\n");
  const result = researchStatus(dir);
  assert.deepEqual(result.voc, [{ cluster: "crm", count: 1, sources: ["s1"] }]);
  assert.equal(result.competitors[0].count, 2);
  append("voc", "unknown,crm,购买者,missing\n");
  assert.throws(() => researchStatus(dir), /Invalid source/);
});

test("rejects linked research directories and invalid levels", t => {
  const dir = workspace(t);
  assert.throws(() => initResearch(dir, "invalid"), /Expected/);
  mkdirSync(join(dir, "elsewhere"));
  symlinkSync(join(dir, "elsewhere"), join(dir, "research"));
  assert.throws(() => initResearch(dir), /linked/);
});
