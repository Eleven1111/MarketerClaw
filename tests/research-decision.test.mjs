import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initResearch, dimensions } from "../scripts/research.mjs";
import { researchCheck } from "../scripts/research-gate.mjs";

const scope = { market: "CN", channel: "自营站", period: "2026-12-01/2026-12-07" };
const rationale = "\n替代方案：先测自然流量\n关键反证：免费工具可能足够\n止损条件：退款后不盈利即停";
const budget = "建议投放 3000 元 [E1]。" + rationale + "\n增量订单：50\n单笔贡献分：8000\n新增成本分：300000";
const entry = "建议进入中国市场 [E1]。" + rationale;
const files = ["research.md", "strategy.md", "channel.md", "selection.md", "product.md"];

function fixture(t, use = "budget") {
  const dir = mkdtempSync(join(tmpdir(), "mc-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { path } = initResearch(dir, "deep");
  const sources = ["同期净增量试验", "财务实付", "广告增量账单"].map((summary, i) =>
    ({ id: "S" + i, summary, origin: "data-" + i, locator: "test/" + i, date: "2026-12-29" }));
  const rows = ["orders", "margin-fen", "cost-fen"].map((id, i) =>
    ({ id, kind: "measured", metric: "other", observations: [{ source: sources[i].id, value: [50, 8000, 300000][i] }] }));
  const proofs = rows.map(({ id }, i) => ({ source: sources[i].id, row: id, at: "汇总表第" + (i+1) + "行", kind: i ? "ledger" : "experiment" }));
  const claim = { id: "E1", statement: "同渠道实测", grade: "A", use, counter: "不支持其他时间段", scope: { ...scope },
    sources: sources.map(s => s.id), proofs: use === "budget" ? proofs : [{ source: "S0", at: "已结算订单第 1 页", kind: "transaction" }] };
  const evidence = { claims: [claim, { id: "E2", statement: "已扣售后", counter: "仅限小样本", grade: "C", sources: ["S1"] }],
    rows, decisions: use === "budget" ? [{ use, rows: rows.map(r => r.id) }] : [] };
  const log = { level: "deep", target: { ...scope }, queries: [1,2,3,4].map(round => ({
    query: "核查" + round, channel: "本地", dimensions, round, sources: claim.sources, finding: "仅限同一渠道" })) };
  function review(text, file = "channel.md") {
    for (const [key, data] of Object.entries({ sources, queries: log, evidence })) {
      writeFileSync(join(path, key + ".json"), JSON.stringify(data));
    }
    return researchCheck("同渠道 [E2]。\n" + text, file, file === "research.md" ? "deep" : undefined, dir);
  }
  return { log, sources, claim, evidence, review };
}

function hold(result, reason) {
  assert.deepEqual(result.blockers, []);
  assert.equal(result.decision?.ok, false);
  assert.match(result.decision.issues.join("\n"), reason);
}

test("N+ and same-market controls pass across all five consumers, even under the link target", t => {
  for (const [use, text] of [["budget", budget], ["market-entry", entry]]) {
    const { review } = fixture(t, use);
    for (const file of files) {
      const { blockers, decision } = review(text, file);
      assert.deepEqual(blockers, []);
      assert.equal(decision?.ok, true, file + ": " + decision?.issues);
      if (use === "budget") assert.equal(decision.netContribution, 100000);
    }
  }
});

test("B/F/L cannot change countries, channels, dates or pass off a listing as payment", t => {
  const { review, claim, log, sources } = fixture(t, "market-entry");
  for (const field of ["market", "period", "channel"]) {
    claim.scope[field] = { market: "JP", period: "2026-11-01/2026-11-07", channel: "分销" }[field];
    hold(review(entry), /市场|期间|渠道/);
    claim.scope[field] = scope[field];
  }
  hold(review(entry.replace("中国", "日本")), /市场/);
  sources[0].scope = { ...scope, market: "JP" };
  hold(review(entry), /市场/);
  delete sources[0].scope;
  claim.proofs[0].kind = "listing";
  claim.reviewed = true;
  hold(review(entry), /依据|类型/);
  claim.proofs[0].kind = "transaction";
  claim.grade = "B";
  hold(review(entry), /独立/);
  claim.proofs.push({ source: "S1", kind: "transaction", at: "订单净额" });
  assert.equal(review(entry).decision.ok, true);
  delete log.target;
  hold(review(entry), /范围/);
});

test("M/C research readiness follows the ledger into every downstream action even without a saved primary", t => {
  const { review, log } = fixture(t);
  const last = log.queries.pop();
  for (const file of files.slice(1)) hold(review(budget, file), /3.*4/);
  assert.match(review(budget, "research.md").blockers[0].detail, /Incomplete research/);
  log.queries.push(last);
  log.stopReason = "缺少研究条件";
  for (const file of files.slice(1)) hold(review(budget, file), /方向|提前/);
  assert.match(review(budget, "research.md").blockers[0].detail, /Insufficient evidence/);
});

test("O reconciles every input and the advertised amount, J uses measured losses", t => {
  const { review, evidence } = fixture(t);
  for (const [from, to] of [["订单：50", "订单：500"], ["8000", "9000"], ["成本分：300000", "成本分：100000"], ["3000 元", "30000 元"]]) {
    const result = review(budget.replace(from, to));
    hold(result, /正文.*台账/);
    assert.equal(result.decision.netContribution, 100000);
  }
  evidence.rows[0].observations[0].value = 30;
  const loss = review(budget.replace("50", "30"));
  hold(loss, /未超过零/);
  assert.equal(loss.decision.netContribution, -60000);
});

test("I and N remain readable, only measured, traceable and unit-consistent rows are eligible", t => {
  const { review, evidence, claim } = fixture(t);
  for (const patch of [{ unit: "fen" }, { source: "S1" }, { row: "unknown" }, { at: " " }, { kind: "listing" }]) {
    const before = claim.proofs[0];
    claim.proofs[0] = { ...before, ...patch };
    hold(review(budget), /单位|依据|原文|行|来源/);
    claim.proofs[0] = before;
  }
  evidence.decisions[0].rows.pop();
  hold(review(budget), /budget|行/);
  evidence.decisions[0].rows.push("cost-fen");
  const row = evidence.rows[0];
  row.kind = "estimated";
  hold(review(budget), /实测/);
  row.kind = "measured";
  row.observations.push({ source: "S2", value: 48 });
  hold(review(budget), /区间|实测/);
  row.observations.pop();
  delete claim.proofs;
  hold(review(budget), /依据|原文/);
  hold(review(budget.replace("订单：50", "订单：500")), /正文.*500.*台账.*50/);
  evidence.rows = [];
  evidence.decisions = [];
  const missing = review(budget);
  hold(missing, /行/);
  assert.equal(missing.decision.netContribution, undefined);
});

test("a risk-specific original is required for pricing, ranking and traffic as well as entry", t => {
  for (const [use, action, kind] of [["pricing", "建议定价 99 元", "transaction"], ["ranking", "首批采购 100 件", "experiment"],
    ["traffic-forecast", "预计流量 3000", "analytics"]]) {
    const { review, claim } = fixture(t, use);
    const text = action + " [E1]。" + rationale;
    claim.proofs[0].kind = kind;
    assert.equal(review(text).decision.ok, true);
    claim.proofs[0].kind = "snippet";
    hold(review(text), /依据|类型/);
  }
});

test("market-entry points to claims when used as a numeric decision by mistake", t => {
  const { review, evidence } = fixture(t, "market-entry");
  evidence.decisions = [{ use: "market-entry", rows: ["orders"] }];
  assert.match(review(entry).blockers[0].detail, /claims.*use/);
});

test("contract exposes planning commands, script location and effective level, including full", async t => {
  const { execFileSync } = await import("node:child_process");
  const { dirname, resolve } = await import("node:path");
  const root = mkdtempSync(join(tmpdir(), "mc-contract-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "campaigns/replay");
  initResearch(dir, "deep");
  writeFileSync(join(dir, "research.md"), "机会与风险");
  const script = resolve("scripts/skill-contract.mjs");
  const run = (...args) => {
    try { return JSON.parse(execFileSync(process.execPath, [script, ...args], { stdio: "pipe" })); }
    catch (e) { if (e.status === 1 && e.stdout.length) return JSON.parse(e.stdout); throw e; }
  };
  const { research } = run("mc-research");
  for (const key of ["init", "plan", "record", "close", "status", "recheck"]) assert.equal(research[key]?.[1], key);
  for (const result of [
    run("--context", "mc-research", "--workspace", root, "--slug", "replay"),
    run("--finish", "mc-research", "campaigns/replay/research.md", "--mode", "full", "--workspace", root),
  ]) {
    assert.equal(result.researchLevel, "deep");
    assert.equal(result.scriptsDir, dirname(script));
  }
});

test("amount reconciliation accepts exact fen and equivalent notation across action verbs only", t => {
  const { review } = fixture(t);
  for (const amount of ["增加预算 30000 元", "加预算 30000 元", "投放 ¥30000", "投放 $3000", "投入 3000 美元", "投放 3000.123 元", "投放 3,00 元", "投放 3000–5000 元", "投放 3000 元，追加 200 元"]) {
    hold(review(budget.replace("投放 3000 元", amount)), /金额|台账|币种|方案/);
  }
  for (const amount of ["增加预算 3,000 元", "投放 ￥3000", "追加预算 0.3 万元", "加投 3000.00 元", "投放 300000 分"]) {
    const result = review(budget.replace("投放 3000 元", amount));
    assert.equal(result.decision?.ok, true, amount + result.decision?.issues);
  }
});

test("a stuck audit holds all five decisions even after the other questions deliver sufficient facts", t => {
  const { log, review } = fixture(t);
  const job = (role, id) => ({ id, role, question:"检查本批交易", firstSource:"授权表", scope:"同期", owner:id, maxSteps:4, stopWhen:"核清或失去权限" });
  log.plan = { decision:"复投", overturnWhen:"净亏损", reviewMode:"independent", totalSteps:12,
    questions:[job("research","q"),job("counter","c"),job("audit","a")] };
  log.queries.forEach((q,i)=>Object.assign(q,{questionId:["q","q","c","a"][i],stepsUsed:1,state:["active","done","done","stuck"][i]}));
  for (const file of files) hold(review(budget,file),/关键问题 a/);
  log.queries.at(-1).state="done";
  for (const file of files) assert.equal(review(budget,file).decision?.ok,true);
});
