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

test("finish honors explicit level in the supplied workspace and allows standalone quick scans", t => {
  const { base, dir, save } = setup(t, "standard");
  const file = join(dir, "research.md");
  writeFileSync(file, report);
  const run = extra => spawnSync(process.execPath, ["scripts/skill-contract.mjs", "--finish", "mc-research", "campaigns/demo/research.md", "--workspace", base, ...extra], { encoding: "utf8" });
  assert.equal(run(["--mode", "standard"]).status, 1);
  save("queries", { level: "standard", queries: [query, { ...query, query: "模板 免费", round: 2 }] });
  const result = run(["--mode", "standard"]);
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

test("action references match their use as warnings, stay local and respect exclusions", t => {
  const {dir,save}=setup(t,"quick");
  const check = text => finishDelivery("mc-selection",join(dir,"selection.md"),text);
  for (const line of ["建议定价 99 元", "首批采购", "预计流量 3000", "建议加预算", "建议投 20 万元"]) {
    const res = check(line+" [E1]");
    assert.equal(res.ok,true,line);
    assert.ok(res.warnings.research.length > 0,line);
  }
  for (const line of ["不建议直接投放 20 万元", "历史投放 2000 元", "压力测试：追加投放 300 元", "每天投入 2 小时", "投放 3 篇小红书笔记"]) {
    const res = check(line+" [E1]");
    assert.equal(res.ok,true,line);
    assert.equal(res.warnings.research.length,0,line);
  }
  save("evidence",{claims:[{...claim,grade:"A",use:"budget"}]});
  assert.ok(check("建议投放 300 元 [E1]。建议定价 99 元。").warnings.research.length > 0);
  assert.equal(check("建议投放 300 元 [E1]").warnings.research.length,0);
  assert.ok(check("研究材料 [E1]。建议投放 300 元").warnings.research.length > 0);
  save("evidence",{claims:[]});
  assert.equal(check("建议投放 300 元 [E1]").ok,false);
});

test("standalone deliverables without ledger do not deadlock on pricing, time, or counts", t => {
  const dir = mkdtempSync(join(tmpdir(), "mc-light-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"campaigns","cup","strategy.md");
  const check = line => finishDelivery("mc-orchestrate",file,
    "核心传播主张 小杯架\n信息屋 外径实测\n竞品差异化 提供尺寸表\n阶段节奏 先测后卖\n预算分配\n"+line).ok;
  assert.equal(check("用户提供预算上限 3 万元，暂不增加预算"),true);
  assert.equal(check("每天投入 2 小时运营社群，投放 3 篇小红书笔记"),true);
  assert.equal(check("定价 99 元"),true);
  assert.equal(check("依据 [E9]"),false);
  const productFile = join(dir,"campaigns","cup","product.md");
  assert.equal(finishDelivery("mc-product",productFile,"产品当前定价 99 元/盒，首批上架 2 个基础口味").ok,true);
});

test("review separates delivery from adoption and checks uncited channel spending", t => {
  const { dir, save } = setup(t, "quick");
  const check = text => finishDelivery("mc-orchestrate", join(dir, "channel.md"), text);
  const uncited = check("建议投放 3000 元。");
  assert.equal(uncited.ok, true);
  assert.equal(uncited.warnings.research.length, 1);
  assert.equal(uncited.decision.ok, false);
  assert.equal(check("不建议投放 3000 元。").decision, undefined);
  assert.equal(check("每天投入 2 小时。").decision, undefined);
  const text = "建议投放 3000 元 [E1]。\n替代方案：维持自然获客\n关键反证：退款增加会抹去利润\n止损条件：七天获客成本超过 80 元即停\n增量订单：50\n单笔贡献分：8000\n新增成本分：300000";
  assert.equal(check(text).decision.ok, false);
  save("evidence",{claims:[{...claim,grade:"A",use:"budget"}]});
  const labelled = check(text);
  assert.equal(labelled.ok, true);
  assert.equal(labelled.decision.ok, false);
  assert.equal(labelled.decision.netContribution, undefined);
  assert.match(labelled.decision.issues.join(" "), /实测/);
  assert.equal(check(text.replace("50","30")).decision.ok, false);
  assert.equal(check(text.replace("关键反证","备注")).decision.ok, false);
  assert.equal(check(text.replace("8000","-")).decision.ok, false);
  assert.equal(check(text.replace("E1","E8")).ok, false);
});

test("high-risk advice without evidence remains deliverable but requires review", () => {
  for (const action of ["建议定价 99 元","首批采购 100 件","预计流量 3000","建议进入日本市场","建议增加预算"]) {
    const report = finishDelivery("mc-product","campaigns/test/product.md",action);
    assert.equal(report.ok, true);
    assert.equal(report.decision.ok, false, action);
    assert.ok(report.warnings.decision.length);
  }
  assert.equal(finishDelivery("mc-copy","campaigns/test/copy.md","建议定价 99 元").decision, undefined);
});

test("market-entry claims validate in ledger, markdown bold/numbered review fields parse, and factual clauses do not false-fire", t => {
  const { dir, save } = setup(t, "quick");
  assert.equal(
    validateResearchEvidence(sources, {
      claims: [{ ...claim, grade: "B", sources: ["a", "b"], use: "market-entry" }],
    }).originCount,
    2
  );
  save("queries", { level: "quick", queries: [{ ...query, sources: ["a", "b"], dimensions: ["需求"] }] });
  save("evidence", { claims: [{ ...claim, grade: "B", sources: ["a", "b"], use: "market-entry" }] });
  const mdEntry = [
    "建议进入日本市场 [E1]。",
    "- **替代方案**：先做跨境小包试单不设本地仓",
    "1. **关键反证**：退换货跨境物流成本可能吞噬毛利",
    "2. **止损条件**：30 天退货率高于 12% 即暂停扩品",
  ].join("\n");
  const entryRes = finishDelivery("mc-orchestrate", join(dir, "channel.md"), mdEntry);
  assert.equal(entryRes.ok, true);
  assert.equal(entryRes.decision?.ok, false);
  assert.ok(entryRes.decision.issues.every(issue => !/替代方案|关键反证|止损条件/.test(issue)));
  assert.match(entryRes.decision.issues.join(" "), /适用范围/);

  save("evidence", { claims: [{ ...claim, grade: "B", sources: ["a", "b"], use: "directional" }] });
  const wrongUseRes = finishDelivery("mc-orchestrate", join(dir, "channel.md"), mdEntry);
  assert.equal(wrongUseRes.ok, true);
  assert.equal(wrongUseRes.decision?.ok, false);

  save("evidence", { claims: [{ ...claim, grade: "B", sources: ["a", "b"], use: "budget" }] });
  const ledgerResearch = [
    report.replace("[E1]", "[E1]"),
    "建议投放 3000 元 [E1]。",
    "替代方案：保持自然获客",
    "关键反证：付费可能挤占自然单",
    "止损条件：七天后每笔增量订单成本超过 80 元即停",
    "增量订单：50 [E1]",
    "单笔贡献分：8000",
    "新增成本分：300000",
  ].join("\n");
  const ledgerRes = finishDelivery("mc-research", join(dir, "research.md"), ledgerResearch, "quick");
  assert.equal(ledgerRes.ok, true);
  assert.equal(ledgerRes.decision?.ok, false);
  assert.match(ledgerRes.decision.issues.join(" "), /实测/);

  assert.equal(finishDelivery("mc-product", "campaigns/plain/product.md", "Merino price at 99").decision?.ok, false);
  const quickObservation = "市场机会快扫：头部竞品的定价 199 元，目前定价 89 元，若支持升至 30 分钟且无投放，单笔只剩 3.10 元。";
  const obsRes = finishDelivery("mc-research", "campaigns/plain/research.md", quickObservation, "quick");
  assert.equal(obsRes.ok, true);
  assert.equal(obsRes.decision, undefined);
});
