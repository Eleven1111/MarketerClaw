import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { campaignResearchLevel, dimensions, initResearch, researchStatus } from "../scripts/research.mjs";

const script = fileURLToPath(new URL("../scripts/research.mjs", import.meta.url));
const cli = (cmd, dir, input, ...args) => JSON.parse(execFileSync(process.execPath, [script, cmd, dir, ...args],
  { input: JSON.stringify(input), stdio: "pipe" }));
const path = (dir, name = "queries.json") => join(dir, "research", name);
const load = dir => JSON.parse(readFileSync(path(dir)));
const save = (dir, data, name) => writeFileSync(path(dir, name), JSON.stringify(data));
const source = { id: "S1", locator: "https://example.org/shop?utm_campaign=this" };
const target = { market: "CN", channel: "自营站", period: "2026-12-01/2026-12-07" };
const question = (id, role = "research", maxSteps = 3) => ({
  id, role, owner: "负责人" + id, question: id + " 是否有净付款", scope: "中国近 90 天",
  firstSource: "授权订单", stopWhen: "确认净交易或无权查看", maxSteps,
});
const plan = (...questions) => ({
  decision: "选首发平台", overturnWhen: "净贡献为负时暂缓", parallel: 5, reviewMode: "independent",
  totalSteps: 15, questions, target,
});
const query = (questionId, round, extra) => ({
  questionId, round, query: "净成交", channel: "订单系统", finding: "可核少量成交",
  dimensions, stepsUsed: 1, sources: ["S1"], ...extra,
});
function setup(t, level = "standard") {
  const dir = mkdtempSync(join(tmpdir(), "mc-plan-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  initResearch(dir, level);
  save(dir, [source], "sources.json");
  return dir;
}

test("CLI preserves the human plan, target and real step counts, limits parallel jobs and supports serial work", t => {
  const dir = setup(t);
  const original = readFileSync(path(dir, "plan.md"), "utf8");
  const input = plan(...["a", "b", "c", "d"].map(id => question(id)));
  const first = cli("plan", dir, input);
  assert.deepEqual(first.next.map(task => task.id), ["a", "b", "c"]);
  assert.equal(first.stepsUsed, 0);
  assert.deepEqual(first.target, target);
  assert.deepEqual(load(dir).target, target);
  assert.equal(load(dir).plan.target, undefined);
  const text = readFileSync(path(dir, "plan.md"), "utf8");
  assert.ok(text.startsWith(original));
  for (const expected of ["选首发平台", "净贡献为负时暂缓", "负责人a", "中国近 90 天", "授权订单", "确认净交易", target.period]) {
    assert.ok(text.includes(expected), expected);
  }
  assert.equal(cli("status", dir, undefined, "--parallel", "1").next.length, 1);
  assert.throws(() => cli("plan", dir, input), /already|existing/i);
  const partial = cli("record", dir, query("a", 1, { stepsUsed: 2, failedSteps: 1 }));
  assert.equal(partial.next[0].stepLimit, 1);
  assert.equal(partial.remainingSteps, 13);
  assert.equal(partial.failedSteps, 1);
  assert.throws(() => cli("record", dir, query("a", 1, { stepsUsed: 2 })), /budget|limit/i);
  const closed = cli("close", dir, { questionId: "a", state: "stuck", reason: "授权超时" });
  assert.equal(closed.stepsUsed, 2);
  assert.equal(closed.rounds, 1);
  assert.deepEqual(closed.next.map(task => task.id), ["b", "c", "d"]);
  assert.deepEqual(closed.branches[0].sourceIds, ["S1"]);
  assert.equal(closed.branchGaps[0].reason, "授权超时");
  assert.equal(closed.branchGaps[0].critical, true);
  assert.throws(() => cli("record", dir, query("a", 2)), /closed|dispatch|inactive/i);
  assert.equal(load(dir).queries.length, 1);
});

test("concurrent jobs cannot consume one another's allocated steps, even if the shorter job reports first", t => {
  const dir = setup(t);
  const input = { ...plan(question("a"), question("b")), totalSteps: 4 };
  assert.deepEqual(cli("plan", dir, input).next.map(job => job.stepLimit), [3, 1]);
  assert.throws(() => cli("record", dir, query("b", 1, { stepsUsed: 2 })), /budget|limit/i);
  const next = cli("record", dir, query("b", 1, { state: "partial" }));
  assert.equal(next.next[0].stepLimit, 3);
  const done = cli("record", dir, query("a", 2, { stepsUsed: 3, state: "done" }));
  assert.equal(done.exhausted, true);
  assert.equal(done.canContinue, false);
  assert.equal(done.deliveryReady, true);
  assert.equal(done.branchGaps[0].id, "b");
});

test("a manual stop prevents further work and still permits no-call handback of pending branches", t => {
  const dir = setup(t);
  cli("plan", dir, plan(question("a"), question("b"), question("f", "followup")));
  cli("record", dir, query("a", 1));
  const result = cli("record", dir, query("a", 2, { state: "done", stopReason: "授权到期，停止取证" }));
  assert.deepEqual(result.next, []);
  assert.equal(result.canContinue, false);
  assert.equal(result.deliveryReady, false);
  assert.equal(result.exhausted, false);
  assert.throws(() => cli("record", dir, query("b", 2)), /stop/i);
  cli("close", dir, { questionId: "b", state: "stuck", reason: "不可访问", gaps: { 需求: "缺回访" } });
  const closed = cli("close", dir, { questionId: "f", state: "skipped", reason: "不再补查" });
  assert.equal(closed.stepsUsed, 2);
  assert.equal(closed.rounds, 2);
  assert.equal(closed.reason, "授权到期，停止取证");
  assert.equal(closed.gaps.需求, "缺回访");
  assert.deepEqual(closed.branchGaps.map(b => b.id), ["b"]);
});

test("budget exhaustion stops dispatch without crediting imaginary rounds or opening formal delivery", t => {
  const dir = setup(t, "deep");
  cli("plan", dir, { ...plan(question("a"), question("b"), question("c", "counter"), question("u", "audit")),
    totalSteps: 2, reviewMode: "self", parallel: 0 });
  const initial = researchStatus(dir);
  assert.equal(initial.next.length, 1);
  assert.equal(initial.next[0].stepLimit, 2);
  const result = cli("record", dir, query("a", 1, { stepsUsed: 2, state: "partial" }));
  assert.equal(result.stopReason, "");
  assert.equal(result.rounds, 1);
  assert.equal(result.action, "continue");
  assert.equal(result.canContinue, false);
  assert.equal(result.exhausted, true);
  assert.equal(result.deliveryReady, false);
  assert.deepEqual(result.next, []);
  assert.equal(result.reviewMode, "self");
  assert.deepEqual(result.branchGaps.map(g => g.state), ["partial", "pending", "pending", "pending"]);
  assert.throws(() => cli("record", dir, query("b", 2)), /budget|limit/i);
  assert.equal(load(dir).queries.length, 1);
});

test("separate counter and final audit, one focused round, no early delivery while review is pending", t => {
  const dir = setup(t, "deep");
  const jobs = plan(question("a"), question("c", "counter"), question("f", "followup"), question("u", "audit"));
  cli("plan", dir, jobs);
  assert.throws(() => cli("record", dir, query("u", 1)), /phase|dispatch/i);
  cli("record", dir, query("a", 1));
  const counter = cli("record", dir, query("a", 2, { state: "done" })).next[0];
  assert.equal(counter.id, "c");
  assert.equal(counter.overturnWhen, jobs.overturnWhen);
  assert.doesNotMatch(JSON.stringify(counter), /授权订单|可核少量成交|选首发平台|S1/);
  cli("record", dir, query("c", 3, { state: "done" }));
  const focus = cli("record", dir, query("f", 4));
  assert.equal(focus.action, "continue");
  assert.equal(focus.deliveryReady, false);
  assert.throws(() => cli("record", dir, query("f", 5)), /followup|follow-up/i);
  assert.equal(cli("record", dir, query("f", 4, { state: "done" })).next[0].id, "u");
  const result = cli("record", dir, query("u", 4, { state: "done" }));
  assert.equal(result.rounds, 4);
  assert.equal(result.stepsUsed, 6);
  assert.equal(result.action, "stop");
  assert.equal(result.deliveryReady, true);
  assert.equal(result.canContinue, false);
  assert.equal(result.exhausted, false);
  assert.deepEqual(result.branchGaps, []);
});

test("an exception found on an existing URL is not saturation, legacy work without costs remains unknown", t => {
  const dir = setup(t);
  const { questionId, stepsUsed, ...old } = query("a", 1, { dimensions: dimensions.slice(0, 3) });
  const fact = { ...old, round: 2, change: "同页新直链费率改变成本测算" };
  const log = { level: "standard", queries: [old, fact], gaps: { 盈利: "缺少净付款" } };
  save(dir, log);
  const result = researchStatus(dir);
  assert.equal(result.stepsUsed, null);
  assert.deepEqual(result.gains, [1, 0]);
  assert.deepEqual(result.factGains, [0, 1]);
  assert.equal(result.changes[0].change, fact.change);
  assert.equal(result.action, "continue");
  assert.equal(result.covered.length, 3);
  assert.equal(result.gaps.盈利, "缺少净付款");
  assert.equal(result.missing.length, 10);
  save(dir, { ...log, queries: [{ ...old, change: fact.change }, fact] });
  assert.equal(researchStatus(dir).reason, "saturated");
});

test("high-impact history comes first and dated reversals and expirations do not add unverified sources", t => {
  const old = setup(t);
  const dir = join(old, "new");
  const low = { locator: "https://example.org/past", summary: "行业故事" };
  const gone = { locator: "https://example.org/fees", summary: "价格" };
  save(old, [low, gone, { ...source, summary: "关键订单" }], "sources.json");
  initResearch(dir, "standard", old);
  save(dir, [{ ...source, locator: "https://example.org/shop" }], "sources.json");
  assert.deepEqual(researchStatus(dir).pendingHistory, [gone.locator, source.locator, low.locator]);
  const date = "2026-12-29";
  const expired = { date, locator: gone.locator, state: "expired" };
  const reversed = { date, locator: source.locator, state: "reversed" };
  cli("record", dir, query("a", 1, { history: expired, sources: [], finding: "原页已撤下" }));
  assert.equal(researchStatus(dir).sourceCount, 0);
  assert.throws(() => cli("record", dir, query("a", 2, { history: { ...reversed, date: "2026-02-30" } })), /history/i);
  const result = cli("record", dir, query("a", 2, { history: reversed, change: "退单后净贡献转负" }));
  assert.deepEqual(result.pendingHistory, [low.locator]);
  assert.deepEqual(result.historyReviews.map(r => r.state), ["expired", "reversed"]);
  assert.equal(result.sourceCount, 1);
});

test("an expired page loses previously credited facts, dimensions and samples for all URL aliases", t => {
  const old = setup(t);
  const dir = join(old, "new");
  initResearch(dir, "standard", old);
  save(dir, [source, { id: "S2", locator: "https://example.org/shop#old" }], "sources.json");
  writeFileSync(path(dir, "voc.csv"), "S1,CRM,用户,退款,,,,,\n", { flag: "a" });
  const review = { locator: source.locator, date: "2026-12-29", state: "expired" };
  const first = cli("record", dir, query("a", 1, { sources: ["S1", "S2"], change: "挂牌价降低" }));
  assert.equal(first.sourceCount, 1);
  assert.equal(first.voc.length, 1);
  assert.throws(() => cli("record", dir, query("a", 2, { history: review })), /history/i);
  const expired = cli("record", dir, query("a", 2, { history: review, sources: [], finding: "原文失效" }));
  for (const key of ["sourceIds", "covered", "changes", "pendingHistory", "voc"]) assert.deepEqual(expired[key], [], key);
  assert.equal(expired.sourceCount, 0);
  assert.deepEqual(expired.gains, [0, 0]);
  assert.equal(expired.deliveryReady, false);
});

test("dated reversal findings count as a new fact even on a previously verified page", t => {
  const old = setup(t);
  const dir = join(old, "new");
  initResearch(dir, "standard", old);
  save(dir, [source], "sources.json");
  const history = { locator: source.locator, date: "2026-12-28", state: "verified" };
  cli("record", dir, query("a", 1, { history }));
  const finding = "退货窗口延长，暂不能认定为净成交";
  const changed = cli("record", dir, query("a", 2, { history: { ...history, date: "2026-12-29", state: "reversed" }, finding }));
  assert.deepEqual(changed.gains, [1, 0]);
  assert.equal(changed.changes[0].change, finding);
  assert.equal(changed.action, "continue");
});

test("bad plans, conflicting target, invalid logs, and linked files cannot overwrite existing work", t => {
  const dir = setup(t);
  const a = question("a");
  const original = { ...load(dir), target };
  save(dir, original);
  for (const input of [plan(a, a), plan({ ...a, maxSteps: -1 }), plan({ ...a, stopWhen: "" }),
    plan(a, { ...question("c", "counter"), owner: a.owner }), plan(a, question("f", "followup"), question("g", "followup")),
    { ...plan(a), target: { ...target, market: "JP" } }]) assert.throws(() => cli("plan", dir, input));
  assert.deepEqual(load(dir), original);
  const originalPlan = join(dir, "original.md");
  renameSync(path(dir, "plan.md"), originalPlan);
  symlinkSync(originalPlan, path(dir, "plan.md"));
  assert.throws(() => cli("plan", dir, plan(a)), /linked/);
  assert.deepEqual(load(dir), original);
  for (const extra of [{ stepsUsed: -1 }, { stepsUsed: undefined }, { failedSteps: 2 }, { stepsUsed: 3.5 },
    { questionId: "unknown" }, { change: " " }, { state: "skipped" }]) {
    save(dir, { ...original, plan: plan(a), queries: [query("a", 1, extra)] });
    assert.throws(() => researchStatus(dir));
  }
  const originalLog = join(dir, "original.json");
  renameSync(path(dir), originalLog);
  symlinkSync(originalLog, path(dir));
  assert.throws(() => cli("record", dir, query("a", 2)), /linked/);
});

test("only a formal report's first-line marker takes precedence over brief, never over the ledger", t => {
  const dir = join(setup(t), "new");
  const marked = level => "<!-- marketerclaw-research-level: " + level + " -->\n原稿";
  const report = join(dir, "research.md");
  initResearch(dir, "quick");
  renameSync(join(dir, "research"), join(dir, "draft"));
  writeFileSync(join(dir, "brief.md"), "> 研究档位 standard");
  writeFileSync(join(dir, "research.draft.md"), marked("deep"));
  writeFileSync(report, "原文\n" + marked("deep"));
  assert.equal(campaignResearchLevel(dir), "standard");
  for (const level of ["quick", "standard", "deep", "exhaustive", "full"]) {
    writeFileSync(report, marked(level));
    assert.equal(campaignResearchLevel(dir), level === "full" ? "deep" : level);
  }
  initResearch(dir, "standard");
  assert.equal(campaignResearchLevel(dir), "standard");
});

test("a verified return does not reactivate pre-expiry dimensions, facts or evidence on old branches", t => {
  const old = setup(t);
  const dir = join(old, "new");
  initResearch(dir, "standard", old);
  save(dir, [source], "sources.json");
  cli("plan",dir,plan(question("a"),question("b")));
  const history = { locator: source.locator, date:"2026-12-28", state:"expired" };
  cli("record",dir,query("a",1,{ dimensions:["规模"], change:"旧价", state:"done" }));
  cli("record",dir,query("b",2,{ history, sources:[], dimensions:["需求"], finding:"原文撤回" }));
  const out = cli("record",dir,query("b",3,{ dimensions:["需求"], history:{...history,state:"verified",date:"2026-12-29"}, change:"新需求" }));
  assert.deepEqual(out.covered,["需求"]);
  assert.deepEqual(out.changes.map(c=>c.change),["新需求"]);
  assert.deepEqual(out.gains,[0,0,1]);
  assert.deepEqual(out.branches[0].sourceIds,[]);
});

test("completed branches allow one honest stop without fabricating another round", t => {
  const dir = setup(t);
  cli("plan",dir,plan(question("a"),question("b")));
  cli("record",dir,query("a",1,{state:"done"}));
  const before = cli("record",dir,query("b",2,{state:"done",change:"仍有新事实"}));
  assert.equal(before.canContinue,false);
  assert.equal(before.deliveryReady,false);
  assert.throws(()=>cli("close",dir,{stopReason:""}));
  const after = cli("close",dir,{stopReason:"只能取得一个来源"});
  assert.equal(after.deliveryReady,true);
  assert.equal(after.rounds,2);
  assert.equal(after.stepsUsed,2);
  assert.equal(after.reason,"只能取得一个来源");
  assert.throws(()=>cli("close",dir,{stopReason:"改写旧理由"}));
});

test("a fully failed branch cannot be presented as successful", t => {
  const dir = setup(t);
  cli("plan",dir,plan(question("a")));
  const failure = query("a",1,{failedSteps:1,sources:[],finding:"超时"});
  assert.throws(()=>cli("record",dir,{...failure,state:"done"}),/fail|success/i);
  cli("record",dir,failure);
  assert.throws(()=>cli("close",dir,{questionId:"a",state:"done",reason:"已结项"}),/fail|success/i);
  const out = cli("record",dir,query("a",2,{state:"done"}));
  assert.equal(out.failedSteps,1);
  assert.equal(out.branchGaps.length,0);
});
