import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dispatchRequest, finishDelivery } from "../scripts/skill-contract.mjs";
import { freeToolPilot } from "../scripts/skill-requirements.mjs";
import { cases, replay } from "./growth-replay.mjs";

test("six requests route to the owner and reject deficient drafts without losing complete ones", async () => {
  for (const {request,...result} of await replay(fileURLToPath(new URL("../",import.meta.url)))) {
    assert.deepEqual(result, {variantsRouted:2,routed:true,mode:true,rejectedWeak:true,rejectedDefect:true,acceptedGood:true}, request);
  }
});

test("preserve explicit owners, ordinary copy, mixed intent and negations", () => {
  for (const [prompt,expected] of [
    ["优化落地页文案","mc-copy"], ["落地页文案优化","mc-copy"],
    ["不做套餐实验，只写广告文案","mc-copy"], ["用户原话和竞品替代页","mc-cmo"],
    ["/mc-copy 免费工具获客","mc-copy"], ["设计海报","mc-poster"],
  ]) {
    const route = dispatchRequest(prompt);
    assert.equal(route.skill,expected,prompt);
    assert.equal(route.mode,undefined,prompt);
  }
  for (const [prompt,skill,mode] of cases) {
    assert.equal(dispatchRequest("/"+skill+" "+prompt).mode,mode);
  }
});

function rejected(index, edit) {
  const [,skill,mode,file] = cases[index];
  const report = finishDelivery(skill,"campaigns/demo/"+file,edit(cases[index][5]),mode);
  assert.ok(report.blockers.some(item => item.type === "mode-field"),mode);
}

test("landing rejects missing trust, duplicated modules and blank evidence even with a full template", () => {
  rejected(0,s => s.replace("信任","首屏"));
  rejected(0,s => s.replace("保修入口折叠"," "));
  rejected(0,s => "```md\n"+s+"\n```");
});

test("alternatives reject false negatives, impossible dates and one-sided comparisons", () => {
  rejected(3,s => s.replace("未知","不支持"));
  rejected(3,s => s.replace("2026-01-10","2026-02-30"));
  rejected(3,s => s.split("\n").slice(0,-1).join("\n"));
});

test("mode labels without content and coercive collection do not count as complete", t => {
  rejected(1,s => s.replace("[推断] 迁移成本","迁移成本"));
  const dir = mkdtempSync(join(tmpdir(), "mc-voice-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "voice.json"), JSON.stringify({
    sources: [{ id: "脱敏访谈 A 第三段", text: "换一家得重新录入", redacted: true }],
    entries: [{ source: "脱敏访谈 A 第三段", quote: "换一家得重新录入", barrier: "迁移成本" }],
  }));
  const tampered = finishDelivery("mc-insight", join(dir, "campaigns/demo/insight.md"),
    cases[1][5].replace("换一家得重新录入", "客户爱便宜"), "voice", dir);
  assert.ok(tampered.blockers.some(item => item.type === "mode-field"), "voice tamper with voice.json");
  rejected(2,s => s.replace("注册后七天，未满期另列","待填"));
  rejected(4,s => s.replace("退款率增加一点停止",""));
  rejected(5,s => s.replace("无需留资显示成本区间","必须留下邮箱才能解锁"));
  rejected(5,s => s.split("\n").slice(1).join("\n"));
});

test("free tool pilot uses qualified people, mature and fully costed cohorts only", () => {
  const run = patch => freeToolPilot({started:1000,completed:800,optedIn:120,qualified:2,
    cost:30000,cap:6000,mature:true,costsComplete:true,...patch});
  assert.equal(run({}).costPerQualified,15000);
  assert.equal(run({}).decision,"stop");
  assert.equal(run({qualified:0}).decision,"stop");
  assert.equal(run({qualified:5}).decision,"review");
  assert.equal(run({qualified:5}).executionAuthorized,false);
  for (const patch of [{cost:null},{costsComplete:false},{mature:false}]) {
    assert.equal(run(patch).decision,"pending");
    assert.equal(run(patch).costPerQualified,null);
  }
  for (const patch of [{qualified:121},{completed:1001},{cost:-1},{started:0},{cap:0},{optedIn:1.5}]) {
    assert.throws(() => run(patch));
  }
});

test("implicit draftMode warns without hard blocking while explicit --mode blocks", () => {
  const incomplete = "流量承诺：包邮\n主指标：支付率";
  const implicit = finishDelivery("mc-dtc", "campaigns/demo/dtc.md", incomplete);
  assert.equal(implicit.ok, true);
  assert.ok(implicit.warnings.missingFields.length > 0);
  const explicit = finishDelivery("mc-dtc", "campaigns/demo/dtc.md", incomplete, "landing");
  assert.equal(explicit.ok, false);
  assert.ok(explicit.blockers.some(item => item.type === "mode-field"));
});

test("comparison facts accept compact prices and boolean answers", () => {
  const text = cases[3][5].replace("不支持 | 支持", "否 | 是")
    .replace("导出 | CSV | 未知", "价格 | 99元 | 129元").replace("待核实", "对方官网");
  assert.equal(finishDelivery("mc-seo", "campaigns/demo/seo.md", text, "alternatives").ok, true);
});

test("marked workbench files keep their explicit mode at CLI handoff", () => {
  for (const [owner, file, mode] of [["mc-dtc","dtc.md","landing"],["mc-seo","seo.md","alternatives"]]) {
    const report = finishDelivery(owner, "campaigns/demo/" + file, "<!-- marketerclaw-mode: " + mode + " -->\n缺表");
    assert.ok(report.blockers.some(b => b.type === "mode-field"));
  }
});
