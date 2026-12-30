import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { dispatchRequest, finishDelivery, skillContract, SKILLS } from "../scripts/skill-contract.mjs";
import { campaignContext } from "../scripts/campaign-context.mjs";
import { videoResearch, compareVideo } from "../scripts/video-research.mjs";

const workspace = fileURLToPath(new URL("fixtures/", import.meta.url));
const dir = join(workspace, "campaigns/video-demo");
const read = file => readFileSync(join(dir, file), "utf8");
const load = () => JSON.parse(read("video-research.json"));
const results = () => JSON.parse(read("results.fixture.json"));
const finish = (skill, file, mode, body = read(file)) => finishDelivery(skill, join(dir,file), body, mode);
function single() {
  const d = load();
  d.samples.length = d.cards.length = 1;
  Object.assign(d.cards[0], { counter: null, gap: "无普通反例" });
  d.variants = [];
  d.productions = [];
  d.plan = null;
  return d;
}

test("video research routes singly or through CMO, original video and matrix still work", () => {
  assert.equal(Object.keys(SKILLS).length, 25);
  for (const q of ["拆解这条视频", "短视频创意机制研究", "/mc-aigc --mode video-research", "爆款短视频拆解"]) {
    assert.equal(dispatchRequest(q).mode, "video-research");
  }
  assert.equal(dispatchRequest("市场调研和短视频拆解").skill, "mc-cmo");
  assert.equal(dispatchRequest("视频提示词，不做短视频拆解").mode, undefined);
  assert.equal(dispatchRequest("抖音脚本").skill, "mc-content");
  assert.deepEqual(skillContract("mc-aigc").files, ["aigc.md"]);
  assert.ok(finish("mc-aigc","aigc.md","video","构图 动作 光线 运镜 声音").ok);
  assert.ok(finish("mc-aigc","aigc.md","matrix","平台 数量 模型 优先级 AI标识").ok);
});

test("campaign artifacts pass their owners, discovery and end-to-end CLI replay", () => {
  for (const [owner, file, mode] of [["orchestrate","brief.md"],["monitor","monitor.md","competitor"],
    ["insight","insight.md"],["analytics","analytics.md","design"],["aigc","aigc.md","video-research"]]) {
    const report = finish("mc-" + owner, file, mode);
    assert.ok(report.ok, JSON.stringify(report.blockers));
    assert.ok(campaignContext("mc-"+owner,{workspace,slug:"video-demo"}).destinations.includes("campaigns/video-demo/"+file));
  }
  for (const owner of ["analytics","aigc","insight","monitor","research"]) {
    assert.ok(campaignContext("mc-"+owner,{workspace,slug:"video-demo"}).upstream.some(s=>s.endsWith("/video-research.json")));
  }
  const cli = fileURLToPath(new URL("../scripts/video-research.mjs",import.meta.url));
  const summary = JSON.parse(execFileSync(process.execPath,[cli,dir,join(dir,"results.fixture.json")]));
  assert.deepEqual(summary.cards, ["M1","M2"]);
  assert.equal(summary.status, "未验证");
  assert.equal(summary.executionAuthorized, false);
});

test("single source, URL aliases and local authorization", () => {
  const d = single(), s = d.samples[0];
  s.source = "https://youtube.com/shorts/abc?utm_medium=share";
  d.samples.push({...s,source:"https://youtu.be/abc?si=extra"});
  assert.equal(videoResearch(d).samples.length, 1);
  d.samples[1].id = "S9";
  assert.throws(()=>videoResearch(d), /同源冲突/);
  d.samples.pop();
  s.source = "sha256:" + "a".repeat(64);
  assert.throws(()=>videoResearch(d), /授权/);
  s.access = "authorized";
  assert.equal(videoResearch(d).cards.length, 1);
});

test("missing, inaccessible or unobserved material cannot support time-coded evidence", () => {
  const d = single(), s = d.samples[0];
  s.access = "unavailable";
  assert.throws(()=>videoResearch(d), /无权观看/);
  s.shots = []; delete s.viewedBy;
  assert.throws(()=>videoResearch(d), /已观看/);
  d.gap = "请上传原片"; d.cards = [];
  assert.equal(videoResearch(d).status, "未验证");
  d.samples = [];
  assert.equal(videoResearch(d).samples.length, 0);
});

test("missing counterexample, transfer boundary, time or test prevents completion", () => {
  for (const change of [d=>delete d.cards[0].test, d=>delete d.cards[0].gap,
    d=>delete d.cards[0].transfer.failure, d=>d.cards[0].observation.start = 7,
    d=>d.samples[0].shots[0].end = 100, d=>d.cards[0].evidence_level = "tested"]) {
    const d = single(); change(d); assert.throws(()=>videoResearch(d));
  }
});

test("one million plays can be ordinary, traffic and missing orders remain separate", () => {
  const d = single(), s = d.samples[0];
  Object.assign(s,{traffic:"organic", published:"2026-12-29", metricSource:"fixture", definition:"same", peers:["B1","B2"]});
  s.metrics.views = 1_000_000;
  d.policy.min = 2;
  for (const [id,views] of [["B1",900000],["B2",1100000]]) {
    d.samples.push({...s,id,peers:[],source:"https://example.org/"+id,metrics:{...s.metrics,views}});
  }
  const first = () => videoResearch(d).samples[0];
  assert.equal(first().median, 1000000);
  assert.equal(first().ratio, 1);
  s.reachReview = "人工复核";
  assert.throws(first, /未确认/);
  s.metrics.views++;
  assert.throws(first,/未确认/);
  s.metrics.views=1500000;
  assert.deepEqual(first().tiers,["传播"]);
  for(const value of [1,0,Infinity,"2",null]){
    d.policy.minRatio=value;
    assert.throws(first,/minRatio/);
  }
  d.policy.minRatio=2;
  assert.throws(first,/未确认/);
  s.metrics.views=2000000;
  assert.deepEqual(first().tiers, ["传播"]);
  delete s.reachReview;
  for (const patch of [{traffic:"unknown"},{traffic:"paid"},{platform:"B站"},{author:null},{definition:"other"},
    {published:"2025-01-01"},{collected:"2027-01-09"}]) {
    const saved = d.samples[1]; d.samples[1] = {...saved,...patch};
    assert.equal(first().ratio, null);
    d.samples[1] = saved;
  }
  d.policy.min = 3;
  assert.equal(first().relative, "未确认相对表现");
  s.sales = {source:"评论",orders:3,attribution:"点击",currency:"CNY"};
  assert.throws(()=>videoResearch(d,dir), /成交缺授权/);
});

test("two production variants need real shared references and complete sections even after reopening", () => {
  const d = load();
  d.variants[1].reason = d.variants[0].reason;
  assert.throws(()=>videoResearch(d,dir), /理由/);
  d.variants[1].reason = "未被引用";
  assert.throws(()=>videoResearch(d,dir), /引用/);
  for (const needle of ["证据：","提示词：","权利：","实拍与AI：","AI标识：","## V1","未验证。E1"]) {
    const body = read("aigc.md").replace(needle, "");
    assert.equal(finish("mc-aigc","aigc.md",undefined,body).ok,false,needle);
  }
});

test("file handoff rejects symlinks and missing ledger", t => {
  const base=mkdtempSync(join(tmpdir(),"video-"));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const campaign=join(base,"campaigns/check");
  mkdirSync(campaign,{recursive:true});
  const check=()=>finishDelivery("mc-aigc",join(campaign,"aigc.md"),read("aigc.md"),"video-research");
  assert.equal(check().ok,false);
  symlinkSync(join(dir,"video-research.json"),join(campaign,"video-research.json"));
  assert.match(check().blockers[0].detail,/链接/);
});

test("results are scoped to the registered experiment, never authorize spend or infer profit significance", () => {
  const data = load(), r = results();
  const check = ()=>compareVideo(data,r,dir);
  for (const patch of [{authorized:false},{traffic:"organic"},{id:"E2"},{platform:"TikTok"},{unit:"click"}]) {
    assert.throws(()=>compareVideo(data,{...r,...patch},dir));
  }
  r.variant.plan = "V2";
  assert.throws(check,/混合/);
  r.variant.plan = "V1";
  r.variant.orders[0].id = "demo-a";
  assert.throws(check,/跨组/);
  r.variant.orders[0].id = "demo-b";
  r.variant.receipts.pop();
  assert.ok(check().blockers.some(x=>x.includes("未对平")));
  for (const arm of [r.control,r.variant]) {
    arm.n = data.plan.target;
    arm.mature = true;
    arm.orders = Array.from({length:40},(_,i)=>({id:arm.plan+"-"+i,amountMinor:1000,currency:"CNY"}));
    arm.receipts = structuredClone(arm.orders);
  }
  r.stopMet = true;
  assert.deepEqual(check().blockers,["合成夹具"]);
  // Simulate the authorized input branch only. Still synthetic, no business conclusion.
  r.kind = "actual";
  assert.equal(check().status,"待人工复核");
  assert.equal(check().executionAuthorized,false);
  r.randomized=false;
  assert.equal(check().conversionOnly,null);
  r.randomized=true;
  r.variant.n *= 2;
  assert.equal(check().srm.alert,true);
  assert.ok(check().blockers.includes("分流异常 SRM"),"M4");
  delete r.control.variableCost;
  assert.equal(check().deltaPerUnit,null);
});

test("video case screening and adaptation route without swallowing mixed requests",()=>{
  for(const query of ["把这条TikTok爆款视频拆解成我们的三条Reels带货脚本","帮我筛选最值得学习的20条短视频案例"])
    assert.deepEqual(dispatchRequest(query),{entry:"mc-cmo",skill:"mc-aigc",mode:"video-research"});
});

test("M2 Markdown fields support continuation lines but reject placeholders and cosmetically different scripts",()=>{
  const body=read("aigc.md");
  const check=content=>finish("mc-aigc","aigc.md","video-research",content).ok;
  assert.ok(check(body.replace(/^(假设|脚本|分镜|证据|CTA|提示词|实拍与AI|平台|权利|AI标识)：/gm,"$1：\n  ")));
  for(const key of ["脚本","分镜","证据"])
    assert.equal(check(body.replace(new RegExp("^"+key+"：.*","m"),key+"：一…！★")),false);
  let i=0;
  assert.equal(check(body.replace(/^脚本：.*$/gm,()=>++i===1?"脚本：查账。":"脚本：\n 查，账！★")),false);
});

test("sales net separates loss, break-even and positive contribution",t=>{
  const folder=mkdtempSync(join(tmpdir(),"video-sales-"));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  writeFileSync(join(folder,"analytics.md"),"S1 来源A");
  const d=single();
  for(const cost of [100,90,80]){
    d.samples[0].sales={source:"来源A",attribution:"首购",currency:"CNY",actual:true,authorized:true,matched:true,mature:true,orders:1,revenue:100,refunds:10,cost};
    const [s]=videoResearch(d,folder).samples;
    assert.equal(s.salesNet,90-cost);
    assert.deepEqual(s.tiers,[cost>=90?"亏损成交记录":"成交记录"]);
  }
});

test("CPA units and missing costs are checked before attribution",()=>{
  const d=load(),r=results();
  const run=()=>compareVideo(d,r,dir);
  for(const value of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1]){
    d.plan.maxCostPerOrder=value;
    assert.throws(run,/获客/);
  }
  d.plan.maxCostPerOrder=149;
  r.variant.spend=300;
  assert.ok(run().blockers.includes("实验组单笔获客成本超过预设上限"));
  assert.match(run().attestationNote,/人工声明/);
  r.variant.spend=401;
  assert.throws(run,/获客/);
  delete r.variant.variableCost;
  assert.ok(run().blockers.some(b=>b.includes("variableCost")));
});
