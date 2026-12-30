import {test} from "node:test";
import assert from "node:assert/strict";
import {cpSync,mkdtempSync,readFileSync,writeFileSync,appendFileSync,symlinkSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {workflow} from "../scripts/video-workflow.mjs";
import {channelBrief,VIDEO_PLATFORMS} from "../scripts/video-production.mjs";
import {locator,compareVideo,isShortLink,videoResearch} from "../scripts/video-research.mjs";
import {productionPack} from "../scripts/video-production.mjs";
const fixture=fileURLToPath(new URL("fixtures/campaigns/video-demo",import.meta.url));
const read=(name,dir=fixture)=>JSON.parse(readFileSync(join(dir,name),"utf8"));
const load=()=>read("video-research.json");
const result=()=>read("results.fixture.json");
function demo(t) {
  const tmp=mkdtempSync(join(tmpdir(),"video-round-")),dir=join(tmp,"demo");
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  cpSync(fixture,dir,{recursive:true});
  return dir;
}
test("8 independent channel briefs and URL identity",()=>{
  assert.equal(new Set(channelBrief(VIDEO_PLATFORMS,"organic").map(x=>x.editing)).size,8);
  assert.throws(()=>channelBrief(["未知"],"paid"));
  for(const url of ["https://www.douyin.com/video/222","https://www.tiktok.com/@one/video/123","https://xiaohongshu.com/explore/aa","https://instagram.com/reel/abc","https://facebook.com/reel/666"])
    assert.equal(locator(url),locator(url+"?tracking=1"));
  assert.notEqual(locator("https://www.bilibili.com/video/BVabc?p=2"),locator("https://www.bilibili.com/video/BVabc?p=1"));
});
test("batch intake keeps old IDs, deduplicates, refuses conflicts atomically",t=>{
  const dir=demo(t), url="https://youtu.be/abcd";
  const first=workflow("intake",dir,{samples:[url,"https://youtube.com/shorts/abcd"]});
  assert.equal(first.added.length,1);
  assert.deepEqual(first.added,first.reused);
  const saved=workflow("load",dir);
  assert.equal(saved.data.samples.at(-1).access,"unavailable");
  assert.throws(()=>workflow("intake",dir,{samples:["https://example.org/new",{source:url,duration:50}]}),/同源/);
  assert.deepEqual(workflow("load",dir),saved);
  assert.throws(()=>workflow("save",dir,{revision:"bad",data:saved.data}),/并发/);
});
test("pack keeps two independent cuts, rejects synthetic proof and incompatible placements",t=>{
  const pack=workflow("pack",demo(t));
  assert.deepEqual(pack.outputs.map(x=>x.duration),[15,15]);
  assert.equal(pack.status,"待补资料");
  const d=load();
  d.productions[0].shots[3].proof=true;
  assert.throws(()=>productionPack(d),/实拍/);
  const e=load();
  e.productions[0].platform="TikTok";
  assert.throws(()=>productionPack(e),/不匹配/);
  const f=load();
  f.productions[0].shots[3].asset.presentsSyntheticCustomerAsReal=true;
  assert.ok(productionPack(f).issues.some(s=>s.includes("合规")));
});
test("repeat buyers, confirmed orders, lead diagnostics and CPA have separate denominators",()=>{
  const d=load(),r=result();
  d.plan.orderScope="all";r.firstOrderOnly=false;
  d.plan.primary=r.primary="costPerOrder";
  for (const arm of [r.control,r.variant]) {
    for (const order of arm.orders) order.buyerId=arm.plan;
    arm.spend=300; arm.leads=7;
  }
  const summary=compareVideo(d,r,fixture);
  assert.equal(summary.variant.buyers,1);
  assert.equal(summary.variant.reconciliation.matched,2);
  assert.equal(summary.variant.costPerOrder,150);
  assert.equal(summary.variant.diagnostics.leads,7);
  r.variant.orders[0].buyerId=r.control.plan;
  assert.throws(()=>compareVideo(d,r,fixture),/跨组/);
  delete r.variant.orders[0].buyerId;
  assert.throws(()=>compareVideo(d,r,fixture),/购买者/);
});
test("pre-registration detects drift, rejects symlinks and avoids duplicate rounds",t=>{
  const dir=demo(t);
  const {fingerprint}=workflow("freeze",dir);
  assert.throws(()=>workflow("freeze",dir),/已冻结/);
  assert.throws(()=>workflow("record",dir,result()),/冻结版本/);
  appendFileSync(join(dir,"aigc.md"),"\n创意已变动");
  assert.throws(()=>workflow("record",dir,{...result(),fingerprint}),/变动/);
  const other=demo(t);
  symlinkSync(dir,join(other,"video-rounds"));
  assert.throws(()=>workflow("freeze",other),/异常/);
});
test("only aggregate data survive, fixture cannot be promoted and reviewed history is preserved",t=>{
  const dir=demo(t),{fingerprint}=workflow("freeze",dir);
  const input={...result(),reportId:"R1",fingerprint};
  const saved=workflow("record",dir,input);
  assert.deepEqual(workflow("record",dir,input),saved);
  assert.equal(read("video-rounds/E1.json",dir).observations.length,1);
  assert.ok(!JSON.stringify(saved).includes("demo-a"));
  const review={digest:saved.digest,outcome:"candidate",reviewer:"tester",scope:"demo",reason:"模拟",counterexample:"S2",next:"调整"};
  assert.throws(()=>workflow("review",dir,review),/未验证/);
  workflow("review",dir,{...review,outcome:"inconclusive"});
  assert.throws(()=>workflow("record",dir,input),/已复核/);
  const state=workflow("load",dir);
  Object.assign(state.data.plan,{id:"E2",cut:"D2",challenger:"V2"});
  workflow("save",dir,state);
  workflow("freeze",dir);
  const h=workflow("history",dir);
  assert.deepEqual(h.map(x=>x.card),["M1","M2"]);
  assert.equal(h[0].review.outcome,"inconclusive");
  assert.equal(h[1].result,null);
  assert.ok(!h.some(x=>x.executionAuthorized));
});

test("simulated review checks primary CPA even when net is higher and never writes a permission",t=>{
  for (const worse of [true,false]) {
    const dir=demo(t),state=workflow("load",dir);
    const d=state.data;
    d.plan.primary="costPerOrder";
    d.plan.currency="CNY";
    const c=d.productions[0];
    c.rightsChecked=c.budgetChecked=true;
    c.shots[2].verified=true;
    c.shots[3].asset.metadataPreserved=true;
    for(const k of ["model","placement","disclosure"]) c.checks[k]={url:"https://example.org/test",scope:"synthetic",date:"2025-01-01",officialReviewed:true};
    workflow("save",dir,state);
    const {fingerprint}=workflow("freeze",dir);
    const r={...result(),fingerprint,reportId:"Simulated",kind:"actual",stopMet:true,primary:d.plan.primary};
    for(const a of [r.control,r.variant]){
      a.n=d.plan.target;a.mature=true;
      a.orders=Array.from({length:a===r.control?30:50},(_,i)=>({id:a.plan+"-"+i,buyerId:a.plan+"-"+i,currency:"CNY",amountMinor:1000}));
      a.receipts=structuredClone(a.orders);
      a.spend=a===r.control?1000:worse?3000:900;
      a.variableCost=5000;
    }
    const observed=workflow("record",dir,r);
    assert.ok(observed.deltaPerUnit>0);
    const review={digest:observed.digest,reviewer:"Test",reason:"fixture",scope:"demo",next:"test",counterexample:"S2",outcome:"candidate",authorized:true,evidenceChecked:true,primaryReviewed:true};
    if(worse) assert.throws(()=>workflow("review",dir,review),/复用候选/);
    else assert.equal(workflow("review",dir,review).executionAuthorized,false);
  }
});

test("shared campaign rejects order detail even in an extra nested field",t=>{
  const dir=demo(t),state=workflow("load",dir);
  state.data.extra={orders:[{buyerId:"fake"}]};
  assert.throws(()=>workflow("save",dir,state),/明细/);
  assert.equal(workflow("load",dir).revision,state.revision);
});

test("canonical URLs, tracking and unresolved short-link warnings",t=>{
  assert.equal(locator("https://youtu.be/abc/?si=1"),"youtube:abc");
  assert.equal(locator("https://www.iesdouyin.com/share/video/123/"),"douyin.com:123");
  for(const k of ["oid","exportId"]) assert.equal(locator("https://channels.weixin.qq.com/feed?"+k+"=A12"),"weixin-channels:A12");
  for(const k of "si spm_id_from vd_source xsec_source tt_from u_code is_from_webapp sender_device feature share_source".split(" "))
    assert.equal(locator("https://example.org/v?"+k+"=a"),"https://example.org/v");
  const samples=["v.douyin.com","vm.tiktok.com","vt.tiktok.com","xhslink.com","b23.tv"].map(h=>"https://"+h+"/id");
  assert.ok(samples.every(isShortLink));
  assert.equal(isShortLink("https://b23.tv.example.org/x"),false);
  const dir=demo(t),data=load();
  data.samples=[];data.cards=[];data.variants=[];data.plan=null;data.productions=[];data.gap="需展开";
  writeFileSync(join(dir,"video-research.json"),JSON.stringify(data));
  assert.equal(workflow("intake",dir,{samples}).shortLinkWarnings.length,5);
  assert.equal(videoResearch(workflow("load",dir).data).shortLinkWarnings.length,5);
});

test("lock recovers from invalid, expired and dead owners but respects live writers",t=>{
  const dir=demo(t),file=join(dir,".video-write.lock");
  const save=()=>workflow("save",dir,workflow("load",dir));
  for(const contents of ["{",JSON.stringify({pid:process.pid,ts:Date.now()-31000}),JSON.stringify({pid:2147483647,ts:Date.now()})]){
    writeFileSync(file,contents); save();
  }
  writeFileSync(file,JSON.stringify({pid:process.pid,ts:Date.now()}));
  assert.throws(save,/EEXIST|写入/);
  assert.equal(read(".video-write.lock",dir).pid,process.pid);
});

test("freeze pins insight and the selected monitor file",t=>{
  for(const name of ["insight.md","monitor.md","compete.md"]){
    const dir=demo(t);
    if(name==="compete.md"){
      cpSync(join(dir,"monitor.md"),join(dir,name));
      const state=workflow("load",dir); state.data.monitor=name; workflow("save",dir,state);
    }
    const {fingerprint}=workflow("freeze",dir);
    appendFileSync(join(dir,name),"\n变动");
    assert.throws(()=>workflow("record",dir,{...result(),fingerprint}),/变动/);
  }
});

function experiment(t,a=400,b=500,plan={}){
  const dir=demo(t),state=workflow("load",dir);
  const d=state.data,c=d.productions[0];
  Object.assign(d.plan,{primary:"buyers",currency:"CNY",...plan});
  c.rightsChecked=c.budgetChecked=c.shots[2].verified=c.shots[3].asset.metadataPreserved=true;
  for(const k of ["model","placement","disclosure"]) c.checks[k]={url:"https://example.org/test",scope:"synthetic",date:"2025-01-01",officialReviewed:true};
  workflow("save",dir,state);
  const {fingerprint}=workflow("freeze",dir);
  const r={...result(),fingerprint,reportId:"Sim",kind:"actual",stopMet:true,primary:d.plan.primary};
  for(const arm of [r.control,r.variant]){
    arm.n=d.plan.target;arm.mature=true;
    arm.orders=Array.from({length:arm===r.control?a:b},(_,i)=>({id:arm.plan+i,buyerId:arm.plan+i,currency:"CNY",amountMinor:1000}));
    arm.receipts=structuredClone(arm.orders);arm.spend=1000;arm.variableCost=5000;
  }
  return {dir,r,record:()=>workflow("record",dir,r),review:(obs,extra={})=>workflow("review",dir,{
    digest:obs.digest,reviewer:"QA",reason:"fixture",scope:"demo",next:"test",counterexample:"S2",outcome:"candidate",
    authorized:true,evidenceChecked:true,primaryReviewed:true,...extra})};
}

test("M9 buyer noise 400 vs 401 and p exactly 0.05 cannot become candidates",t=>{
  for(const [a,b] of [[400,401],[301,350]]){
    const x=experiment(t,a,b),obs=x.record();
    assert.equal(obs.variant.n,8158);
    assert.ok(obs.deltaPerUnit>0);
    if(a===400) assert.equal(obs.conversionOnly.p_value.toFixed(2),"0.97");
    else {assert.equal(obs.conversionOnly.p_value,0.05);assert.ok(obs.conversionOnly.ci[0]>0);}
    assert.throws(()=>x.review(obs),/显著/);
  }
});
test("peeks count changed reports only and require explicit adjustment",t=>{
  const x=experiment(t),first=x.record();
  assert.deepEqual(x.record(),first);
  x.r.variant.refunds++;
  const last=x.record();
  assert.equal(last.peekingCount,1); assert.equal(last.peekingWarning,true);
  assert.throws(()=>x.review(last),/窥|多次/);
  const review=x.review(last,{peekingAdjusted:true});
  assert.match(review.statisticalScope,/转化率/); assert.equal(review.peekingAdjusted,true);
});
test("M5 losing challenger cannot win even with significant lift and positive delta",t=>{
  for(const net of [0,-1]){
    const x=experiment(t);
    x.r.control.variableCost=500000;x.r.variant.variableCost=500000-net;
    const obs=x.record();
    assert.ok(obs.deltaPerUnit>0 && obs.variant.net===net);
    assert.throws(()=>x.review(obs),/复用候选/);
  }
});
test("M7 invalid official evidence is blocked",()=>{
  const d=load();
  for(const url of ["bad","javascript:alert(1)","http://example.org"]){
    d.productions[0].checks.placement={url,date:"2025-01-01",scope:"ads",officialReviewed:true};
    const pack=productionPack(d);
    assert.ok(pack.issues.includes("D1 placement 官方资料待核"));assert.match(pack.attestationNote,/人工/);
  }
});
test("M8 currency mix between successive observations fails even without plan currency",t=>{
  const x=experiment(t,400,500,{currency:undefined});
  x.record();x.r.currency="USD";
  for(const arm of [x.r.control,x.r.variant]) for(const row of [...arm.orders,...arm.receipts]) row.currency="USD";
  assert.throws(x.record,/混入其他币种/);
});
test("CPA ceiling applies even with buyer primary, including unavailable CPA",t=>{
  for(const spend of [undefined,1000,1001]){
    const x=experiment(t,400,500,{maxCostPerOrder:2});
    x.r.variant.spend=spend;
    const obs=x.record();
    if(spend===1000) assert.equal(x.review(obs).outcome,"candidate");
    else assert.throws(()=>x.review(obs),/获客|未验证/);
  }
});

test("all eight channel guides expose sourced placement and disclosure fields",()=>{
  const organic=workflow("channels",fixture,{platforms:VIDEO_PLATFORMS,purpose:"organic"});
  const paid=channelBrief(VIDEO_PLATFORMS,"paid");
  assert.equal(organic.length,8);
  for(const [i,row] of organic.entries()){
    assert.equal(row.last_verified,"2026-12-30");
    for(const k of ["aspectRatio","duration","safeZone","commercialDisclosure","aiDisclosure","organicCTA","paidCTA","audioLicense"])
      assert.ok(row.fields[k]?.length,k);
    assert.ok(row.sources.length && row.sources.every(s=>new URL(s.url).protocol==="https:"));
    assert.equal(row.conversion,row.fields.organicCTA);
    assert.equal(paid[i].conversion,row.fields.paidCTA);
    assert.notEqual(row.conversion,paid[i].conversion);
  }
});

test("standalone AIGC install does not invent missing platform rules",async t=>{
  const base=mkdtempSync(join(tmpdir(),"video-standalone-"));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const root=join(base,"mc-aigc");
  for(const name of ["video-production.mjs","check-compliance-refs.mjs"])
    cpSync(fileURLToPath(new URL("../scripts/"+name,import.meta.url)),join(root,"scripts",name));
  writeFileSync(join(root,"SKILL.md"),"mc-aigc");
  const standalone=await import(join(root,"scripts/video-production.mjs"));
  const notice="缺 mc-content 平台规格目录，需人工核验官方规则";
  assert.equal(standalone.channelBrief(["抖音"],"paid")[0].notice,notice);
  assert.ok(standalone.productionPack(load()).issues.includes("D1 "+notice));
});
