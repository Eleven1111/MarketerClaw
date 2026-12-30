import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initResearch } from "../scripts/research.mjs";
import { recheckResearch } from "../scripts/skill-requirements.mjs";

const run = (dir, ...ids) => spawnSync(process.execPath,
  ["scripts/skill-requirements.mjs", "recheck", dir, ...ids], { encoding: "utf8" });

function campaign(t) {
  const root = mkdtempSync(join(tmpdir(), "mc-recheck-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "campaigns", "demo");
  const { path } = initResearch(dir, "quick");
  const save = (name, value) => writeFileSync(join(path, name + ".json"), JSON.stringify(value));
  save("queries", { level: "quick", queries: [
    { round: 1, query: "报价", channel: "官网", dimensions: ["价格"], sources: ["a"], finding: "有付费版" },
  ] });
  save("sources", [{ id: "a", origin: "shop", locator: "https://example.org", date: "2026-01-01", summary: "报价" }]);
  save("evidence", { claims: ["E1", "E2", "E10"].map(id => ({
    id, statement: "有付费版", grade: "C", sources: ["a"], counter: "缺成交记录",
  })) });
  const write = (name, content) => writeFileSync(join(dir, name), content);
  return { root, dir, write };
}

test("recheck only follows visible, exact IDs in downstream files and never rewrites drafts", t => {
  const { dir, write } = campaign(t);
  const channel = "手工修改\r\n建议投放 500 元 [E1]。\r\n";
  write("channel.md", channel);
  write("insight.md", "访谈 [E2] 与报价 [E1] [E1]。");
  write("monitor.md", "正文 [E10] <!-- [E1] -->\n~~~md\n[E2]\n~~~");
  write("product.md", "保留 [E10]。");
  write("research.md", "机会 [E1] [E2] [E10]");
  write("copy.md", "其他文件 [E1]");
  const result = run(dir, "E1", "E2", "E1");
  assert.equal(result.status, 0, result.stderr);
  const { ok, affected, needsReview } = JSON.parse(result.stdout);
  assert.equal(ok, true);
  assert.deepEqual(affected.map(item => item.file).sort(), ["channel.md", "insight.md"]);
  assert.deepEqual(needsReview, ["channel.md"]);
  const review = affected.find(item => item.file === "channel.md");
  const finish = spawnSync(process.execPath, ["scripts/skill-contract.mjs", "--finish", "mc-orchestrate",
    join(dir, "channel.md")], { encoding: "utf8" });
  assert.equal(finish.status, 0, finish.stderr);
  assert.equal(review.ok, true);
  assert.equal(review.decision.ok, false);
  assert.deepEqual(review.decision, JSON.parse(finish.stdout).decision);
  assert.deepEqual(review.ids, ["E1"]);
  assert.deepEqual(affected.find(item => item.file === "insight.md").ids.sort(), ["E1", "E2"]);
  assert.equal(readFileSync(join(dir, "channel.md"), "utf8"), channel);
});

test("recheck detects deleted claims and hard delivery failures separately from advice", t => {
  const { dir, write } = campaign(t);
  write("selection.md", "原文 [E99]");
  write("strategy.md", "缺少策略必填字段 [E1]");
  write("product.md", "建议定价 99 元 [E1]");
  const result = run(dir, "E99", "E1");
  assert.equal(result.status, 1, result.stderr);
  const { ok, affected, needsReview } = JSON.parse(result.stdout);
  assert.equal(ok, false);
  assert.deepEqual(needsReview, ["product.md"]);
  assert.ok(affected.find(item => item.file === "selection.md").blockers.some(b => /Unknown claim E99/.test(b.detail)));
  assert.ok(affected.find(item => item.file === "strategy.md").blockers.some(b => b.type === "strategy-field"));
});

test("recheck rereads changed grades and rejects a linked ledger without altering human edits", async t => {
  const { root, dir, write } = campaign(t);
  const draft = "手动补录的原有观察 [E1]。";
  write("compete.md", draft);
  const check = async () => (await recheckResearch(dir, ["E1"])).affected[0];
  assert.equal((await check()).ok, true);
  const ledger = join(dir, "research", "evidence.json");
  const evidence = JSON.parse(readFileSync(ledger, "utf8"));
  evidence.claims[0].grade = "D";
  writeFileSync(ledger, JSON.stringify(evidence));
  assert.match((await check()).blockers[0].detail, /推断/);
  renameSync(ledger, join(root, "outside.json"));
  symlinkSync(join(root, "outside.json"), ledger);
  assert.match((await check()).blockers[0].detail, /linked/);
  assert.equal(readFileSync(join(dir, "compete.md"), "utf8"), draft);
});

test("recheck covers all consumers, returns an empty result for unrelated changes and rejects invalid IDs", async t => {
  const { dir, write } = campaign(t);
  const files = ["channel.md", "compete.md", "insight.md", "monitor.md", "product.md", "selection.md", "strategy.md"];
  for (const file of files) write(file, "报价 [E1]");
  const { affected } = await recheckResearch(dir, ["E1"]);
  assert.deepEqual(affected.map(item => item.file).sort(), files);
  assert.deepEqual(await recheckResearch(dir, ["E2"]), { ok: true, affected: [], needsReview: [] });
  for (const ids of [[], ["E1", "../E2"], ["E1,E2"], ["e3"]]) {
    const result = run(dir, ...ids);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /claim ID/i);
  }
});

test("recheck refuses linked campaign roots and documents without reading their targets", async t => {
  const { root, dir } = campaign(t);
  symlinkSync(dir, join(root, "linked"));
  symlinkSync(join(root, "campaigns"), join(root, "parent"));
  for (const linked of [join(root, "linked"), join(root, "parent", "demo")]) {
    await assert.rejects(recheckResearch(linked, ["E1"]), /linked/);
  }
  writeFileSync(join(root, "outside.md"), "private [E1]");
  symlinkSync(join(root, "outside.md"), join(dir, "channel.md"));
  await assert.rejects(recheckResearch(dir, ["E1"]), /linked/);
});
