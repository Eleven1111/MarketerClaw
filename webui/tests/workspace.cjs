// Run with node tests/workspace.cjs from webui/. Exercise the route handlers without a server or model.
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const root = path.resolve(process.argv[2] || process.cwd());
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mc-web-"));
const workspace = process.env.MC_WORKSPACE = path.join(tmp,"selected");
delete process.env.MC_HOME;
const repo = path.join(tmp,"repo");
for (const base of [workspace,repo]) {
  const dir = path.join(base,"campaigns/demo");
  fs.mkdirSync(path.join(dir,"research"),{recursive:true});
  fs.writeFileSync(path.join(dir,"brief.md"),base===workspace?"chosen brief":"wrong brief");
  fs.writeFileSync(path.join(dir,"research/gaps.md"),"missing evidence");
  fs.writeFileSync(path.join(dir,"research.md"),"prior");
}
for (const name of ["scripts","skills"]) fs.symlinkSync(path.resolve(root,"..",name),path.join(repo,name));
fs.mkdirSync(path.join(repo,"webui"));
process.chdir(path.join(repo,"webui"));
const modules = new Map();
function load(file) {
  if(modules.has(file)) return modules.get(file);
  const source=fs.readFileSync(file+".ts","utf8");
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exports={};
  function resolve(id) {
    if(id.startsWith("@/")) return load(path.join(root,"src",id.slice(2)));
    if(id.endsWith(".mjs")) return modules.get(path.resolve(path.dirname(file),id));
    if(id.startsWith(".")) return load(path.resolve(path.dirname(file),id));
    return require(id);
  }
  Function("exports","require",js)(exports,resolve);
  modules.set(file,exports);
  return exports;
}
const route=(name)=>load(path.join(root,"src/app/api",name,"route"));
const req=(body)=>({headers:new Headers({"content-type":"application/json"}),json:async()=>body});
const results={};
async function run(){
  for (const name of ["skill-contract","check-deliverable","research","campaign-context","skill-registry","lib"]) {
    const file = path.resolve(root, "../scripts", name+".mjs");
    modules.set(file, await import(file));
  }
  const buildContextPrompt = body => load(path.join(root,"src/lib/agent-runner")).buildContextPrompt(body);
  const parse = load(path.join(root,"src/lib/rubric")).parseReviewRubric;
  results.noImpliedPass = parse("total: 92").verdict === "unknown" &&
    parse("verdict: pass").verdict === "pass" && parse("verdict: PASSING").verdict === "unknown";
  const hosted = buildContextPrompt({prompt:"小样本零成交并核对埋点对账",targetFile:"analytics.md",engineOverride:"api"});
  results.hostedContext = hosted.system.includes("small-sample-decisions.md") &&
    hosted.system.includes("tracking.md") &&
    hosted.system.includes("- **实验与经营计算**") &&
    hosted.system.includes("分流异常") && hosted.system.includes("无工具") &&
    !/contract\.mjs|SCRIPTS_DIR|python3/.test(hosted.system);
  const hostedCopy = buildContextPrompt({prompt:"按小马宋风格改写详情页",targetFile:"copy.md",engineOverride:"api"});
  results.hostedCopyGuidance = hostedCopy.system.includes("copy-masters-styles.md") &&
    !/python3|lint_draft\.py/.test(hostedCopy.system);
  const hostedCmo = buildContextPrompt({prompt:"新品先做什么",skillId:"mc-cmo",engineOverride:"api"});
  results.hostedCmoHeader = hostedCmo.system.includes("先交付，后提醒；仅高危前置拦截一次");
  const allSkills = Object.keys(modules.get(path.resolve(root,"../scripts/skill-registry.mjs")).SKILLS);
  results.noUninjectedRefsInApi = allSkills.every(skillId => {
    const sys = buildContextPrompt({ prompt: "通用起草", skillId, engineOverride: "api" }).system;
    return !/references\/[\w-]+\.md/.test(sys);
  });
  const res=await route("dispatch").POST(req({prompt:"市场进入"}));
  results.researchLevel=(await res.json()).researchLevel==="deep";
  const growth = await route("dispatch").POST(req({prompt:"免费工具获客"}));
  results.growthMode = (await growth.json()).mode === "free-tool" &&
    buildContextPrompt({prompt:"免费工具获客"}).user.includes("--mode free-tool") &&
    !buildContextPrompt({prompt:"免费工具获客", targetFile:"copy.md"}).user.includes("--mode free-tool");
  const prompts=["strategy","brief","channel"].map(skillId => buildContextPrompt({
    prompt:"test", campaignSlug:"demo", skillId, targetFile:skillId+".md",
  }));
  const prompt=prompts[0];
  results.owner=prompts.every(p=>p.system.includes("name: mc-orchestrate"));
  results.brief=prompt.user.includes("chosen brief")&&!prompt.user.includes("wrong brief");
  results.evidence=prompt.user.includes("missing evidence");
  const put=(body)=>route("campaigns/[slug]").PUT(req(body),{params:{slug:"demo"}});
  const project = async (slug="demo") => route("campaigns/[slug]").GET({
    nextUrl:new URL("http://localhost/"),
  }, {params:{slug}}).json();
  results.defaultLevel = (await project()).researchLevel==="quick";
  const incomplete = "流量承诺：包邮\n主指标：支付率";
  const growthScanImplicit = await route("compliance").POST(req({campaignSlug:"demo",filePath:"dtc.md",content:incomplete}));
  const growthScanImplicitBody = await growthScanImplicit.json();
  results.growthScanImplicit = growthScanImplicitBody.ok === true && growthScanImplicitBody.warningCount > 0;
  const growthScanExplicit = await route("compliance").POST(req({campaignSlug:"demo",filePath:"dtc.md",content:incomplete,mode:"landing"}));
  results.growthScan = (await growthScanExplicit.json()).ok === false;
  results.growthSaveImplicit = (await put({file:"dtc.md",content:incomplete})).status === 200;
  const growthSave = await put({file:"dtc.md",content:incomplete,mode:"landing"});
  results.growthSave = growthSave.status === 422;
  fs.unlinkSync(path.join(workspace,"campaigns/demo/dtc.md"));
  for (const [targetFile, mode] of [["dtc.md","landing"],["seo.md","alternatives"],["aigc.md","video-research"]]) {
    const content = "待补充的专项草稿";
    const save = await put({file:targetFile,mode,content,draft:true});
    const get = () => route("campaigns/[slug]").GET({
      nextUrl: new URL("http://localhost/?file=.drafts/" + targetFile),
    },{params:{slug:"demo"}}).json();
    const opened = await get();
    const edited = content + "（已修改）";
    await put({file:targetFile,content:"<!-- marketerclaw-mode: " + mode + " -->\n" + edited,draft:true});
    const scan = await route("compliance").POST(req({campaignSlug:"demo",filePath:targetFile,content:edited}));
    results[mode] = save.ok && opened.mode === mode && opened.content === content && (await get()).mode === mode &&
      (await get()).content === edited &&
      buildContextPrompt({prompt:"修改",campaignSlug:"demo",targetFile}).user.includes("--mode " + mode) &&
      (await scan.json()).ok === false && (await put({file:targetFile,content:edited})).status === 422;
    fs.unlinkSync(path.join(workspace, "campaigns/demo/.drafts", targetFile));
  }
  const videoDir = path.join(workspace,"campaigns/video-demo");
  fs.cpSync(path.join(root,"../tests/fixtures/campaigns/video-demo"),videoDir,{recursive:true});
  const videoGet = async () => route("campaigns/[slug]").GET({
    nextUrl: new URL("http://localhost/?file=aigc.md"),
  },{params:{slug:"video-demo"}}).json();
  const originalVideo = await videoGet();
  const videoSave = await route("campaigns/[slug]").PUT(req({
    file:"aigc.md",content:originalVideo.content+"\n补充：复核人待定",
  }),{params:{slug:"video-demo"}});
  const editedVideo = await videoGet();
  results.videoMode = originalVideo.mode==="video-research" && !originalVideo.content.includes("marketerclaw-mode") &&
    videoSave.ok && editedVideo.mode==="video-research" && editedVideo.content.endsWith("复核人待定") &&
    (await put({file:"copy.md",content:"测试",draft:true,mode:"video-research"})).status===400;

  const videoPath = path.join(videoDir,"video-research.json");
  const ledger = JSON.parse(fs.readFileSync(videoPath,"utf8"));
  const privateData = {source:"/Users/private/name.mov",orders:[{buyerId:"PRIVATE_BUYER",id:"PRIVATE_ORDER"}]};
  Object.assign(ledger.samples[0],privateData,{author:"PRIVATE_AUTHOR",viewedBy:"PRIVATE_VIEWER"});
  ledger.samples[0].shots[0].action="展示错误 /Users/private/movie.mp4";
  ledger.samples[0].shots[0].proof=privateData;
  ledger.samples.push(...Array.from({length:200},(_,i)=>({...ledger.samples[0],id:"Extra"+i})));
  const rawVideo = JSON.stringify(ledger);
  fs.writeFileSync(videoPath,rawVideo);
  fs.mkdirSync(path.join(videoDir,"video-rounds"));
  const round = {frozen:{plan:ledger.plan,privateData},fingerprint:"PRIVATE_HASH",observations:[
    {status:"PRIVATE_SUPERSEDED"},{status:"待人工复核",variant:{net:566,...privateData},peekingWarning:true,
      conversionOnly:{p_value:0.04,ci:[0.1,0.5]},...privateData}],review:{outcome:"inconclusive",reviewer:"PRIVATE_REVIEWER"}};
  fs.writeFileSync(path.join(videoDir,"video-rounds/ConfidentialFile.json"),JSON.stringify(round));
  const {summarizeVideoLedger} = load(path.join(root,"src/lib/agent-runner"));
  const briefVideo = summarizeVideoLedger(rawVideo,900);
  results.videoBounded = rawVideo.length>12000 && briefVideo.length<=900 && !!JSON.parse(briefVideo).omitted &&
    !/PRIVATE|buyerId|\/Users/.test(briefVideo) && !!JSON.parse(summarizeVideoLedger("{broken")).warning;
  results.videoContext = ["cli","api"].every(engineOverride=>["aigc.md","analytics.md"].every(targetFile=>{
    const {user}=buildContextPrompt({prompt:"复查",campaignSlug:"video-demo",targetFile,engineOverride});
    const rows=user.split("\n").filter(line=>line.startsWith("{"));
    const [summary,history]=rows.map(line=>JSON.parse(line));
    return rows.length===2 && rows.every(line=>line.length<=6000) && summary.plan.id==="E1" &&
      summary.cards.some(c=>c.id==="M1") && summary.samples.some(s=>s.id==="S1" && s.shots[0].action.includes("展示错误")) &&
      history.latest.variant.net===566 && history.latest.conversionOnly.p_value===0.04 && history.latest.peekingWarning &&
      history.review.outcome==="inconclusive" && !/PRIVATE|buyerId|\/Users|ConfidentialFile/.test(user);
  }));
  const pasted = buildContextPrompt({
    prompt:'核对 /Users/private/data.csv',currentContent:JSON.stringify(privateData),
    campaignSlug:"video-demo",targetFile:"aigc.md",engineOverride:"api",
  }).user;
  results.videoPastedPrivacy = !/PRIVATE|buyerId|\/Users/.test(pasted) && pasted.includes("交易明细已隐藏");
  const file="research.md";
  const research = (prompt, researchLevel) => buildContextPrompt({
    campaignSlug:"demo",targetFile:file,prompt,researchLevel,
  }).user.match(/研究档位 (quick|standard|deep|exhaustive)/g)?.join(",");
  const briefPath = path.join(workspace,"campaigns/demo/brief.md");
  const queriesPath = path.join(workspace,"campaigns/demo/research/queries.json");
  fs.writeFileSync(briefPath,"> 研究档位 deep");
  results.briefLevel = research("市场调研") === "研究档位 deep" &&
    (await put({file,content:"机会与风险"})).status === 422;
  fs.writeFileSync(queriesPath,JSON.stringify({level:"standard",queries:[]}));
  results.queryLevel = research("市场调研") === "研究档位 standard" &&
    research("快速市场调研") === "研究档位 quick" && research("市场调研","exhaustive") === "研究档位 exhaustive";
  fs.writeFileSync(queriesPath,JSON.stringify({level:"quick",queries:[]}));
  const scanQuick = async () => (await route("compliance").POST(req({
    campaignSlug:"demo",filePath:file,content:"不完整的报告",
  }))).json();
  results.quickQueries = (await scanQuick()).findings.some(f=>f.category==="专项模式必填项缺失");
  fs.unlinkSync(queriesPath);
  fs.writeFileSync(briefPath,"> 研究档位 quick");
  results.quickBrief = (await scanQuick()).findings.some(f=>f.category==="专项模式必填项缺失");
  fs.writeFileSync(briefPath,"chosen brief");
  const draft=await put({file,content:"draft",draft:true});
  results.draft=draft.ok&&fs.existsSync(path.join(workspace,"campaigns/demo/.drafts",file));
  const scanResearch = async (body = {}) => (await route("compliance").POST(req({
    campaignSlug:"demo",filePath:file,content:"机会",...body,
  }))).json();
  const reopened = async () => route("campaigns/[slug]").GET({
    nextUrl:new URL("http://localhost/?file=.drafts/research.md"),
  }, {params:{slug:"demo"}}).json();
  const savedResearch = await put({file,content:"机会",draft:true,researchLevel:"full"});
  const document = await reopened();
  results.researchDraft = savedResearch.ok && document.researchLevel === "deep" && document.content === "机会" &&
    document.mode === undefined && research("市场调研") === "研究档位 deep" &&
    (await scanResearch()).ok === false && (await put({file,content:"机会"})).status === 422;
  const forged = "<!-- marketerclaw-research-level: quick -->\n机会";
  results.markerCannotDowngrade = (await scanResearch({content:forged})).ok===false &&
    (await put({file,content:forged})).status===422 && (await reopened()).researchLevel==="deep";
  results.researchValidation = (await put({file,content:"机会",draft:true,researchLevel:"landing"})).status === 400 &&
    (await put({file:"dtc.md",content:"机会",draft:true,researchLevel:"deep"})).status === 400 &&
    (await put({file,content:"机会",mode:"quick",researchLevel:"deep"})).status === 400 &&
    (await scanResearch({campaignSlug:undefined,researchLevel:"deep"})).ok === false;
  const invalidLevel = value => {
    try { buildContextPrompt({prompt:"市场调研",researchLevel:value});return false; }
    catch(e) { return /档位/.test(e.message); }
  };
  results.noCampaign = buildContextPrompt({prompt:"调研",skillId:"mc-research",researchLevel:"full"}).user.includes("研究档位 deep") &&
    ["bad", "", null, ["quick"]].every(invalidLevel);
  fs.mkdirSync("research");
  fs.writeFileSync("research/evidence.json","unrelated to this detached scan");
  results.detachedScan = (await scanResearch({campaignSlug:undefined})).ok === true;
  const custom = await route("campaigns").POST(req({slug:"custom-level",goal:"快速市场调研",researchLevel:"full"}));
  results.customLevel = custom.ok && (await custom.json()).researchLevel==="deep" && (await project("custom-level")).researchLevel==="deep" &&
    fs.readFileSync(path.join(workspace,"campaigns/custom-level/brief.md"),"utf8").includes("> 研究档位 deep");
  const customDir = path.join(workspace,"campaigns/custom-level");
  const customSave = (body) => route("campaigns/[slug]").PUT(req(body),{params:{slug:"custom-level"}});
  const savedQuick = await customSave({file,content:"风险与机会",researchLevel:"quick"});
  const {finishDelivery} = modules.get(path.resolve(root,"../scripts/skill-contract.mjs"));
  const quickText = fs.readFileSync(path.join(customDir,file),"utf8");
  results.quickNoLedger = savedQuick.ok && !fs.existsSync(path.join(customDir,"research")) &&
    finishDelivery("mc-research",path.join(customDir,file),quickText).ok;
  const customDraft = path.join(customDir,".drafts",file);
  const deepDraft = { file, content: "风险与机会", draft: true, researchLevel: "deep" };
  await customSave(deepDraft);
  const switched = await customSave({ ...deepDraft, draft:false, researchLevel:"quick" });
  results.switchedLevel = switched.ok && !fs.existsSync(customDraft) && (await project("custom-level")).researchLevel==="quick";
  fs.writeFileSync(customDraft,"风险与机会");
  await customSave({file,content:"风险与机会",researchLevel:"quick"});
  results.legacyFinal = !fs.existsSync(customDraft);
  await customSave({ ...deepDraft, content:"另一份草稿" });
  await customSave({file,content:"风险与机会",researchLevel:"quick"});
  results.preserveDifferentDraft = fs.readFileSync(customDraft,"utf8").endsWith("另一份草稿");
  const channel = "建议投放 300 元。\n替代方案：现有渠道\n关键反证：没有成交\n止损条件：出现亏损";
  const cli = finishDelivery("mc-orchestrate",path.join(customDir,"channel.md"),channel);
  const api = await (await customSave({file:"channel.md",content:channel})).json();
  const scanChannel = await (await route("compliance").POST(req({campaignSlug:"custom-level",filePath:"channel.md",content:channel}))).json();
  results.decisionParity = api.ok && scanChannel.ok && cli.ok && cli.decision?.ok===false &&
    [api.report,scanChannel].every(item=>JSON.stringify(item.decision)===JSON.stringify(cli.decision));
  // A document may be saved while a mismatched payment recommendation is held.
  const bound = "bound-claim";
  await route("campaigns").POST(req({slug:bound,goal:"市场调研"}));
  const bDir = path.join(workspace,"campaigns",bound);
  const {initResearch} = modules.get(path.resolve(root,"../scripts/research.mjs"));
  const {path:bData}=initResearch(bDir,"quick");
  const bSave=(name,value)=>fs.writeFileSync(path.join(bData,name+".json"),JSON.stringify(value));
  const target={market:"CN",channel:"自营",period:"2026-12-01/2026-12-07"};
  const rows=["orders","margin-fen","cost-fen"].map((id,i)=>({
    id,kind:"measured",metric:"other",observations:[{source:"S"+i,value:[50,8000,300000][i]}],
  }));
  const ids=["S0","S1","S2"];
  bSave("sources",ids.map(id=>({id,origin:id,locator:"fixture/"+id,date:"2026-12-29",summary:"测试数据"})));
  bSave("queries",{level:"quick",target,queries:[{query:"同批数据",round:1,channel:"授权表",finding:"已核对",dimensions:["盈利"],sources:ids}]});
  bSave("evidence",{rows,decisions:[{use:"budget",rows:rows.map(r=>r.id)}],claims:[{
    id:"E1",grade:"A",sources:ids,use:"budget",statement:"真实分流",counter:"不可跨渠道",scope:target,
    proofs:rows.map(({id},i)=>({source:ids[i],row:id,kind:i?"ledger":"experiment",at:"第 "+i+" 行"})),
  }]});
  const matchesReview = async orders => {
    const content=["建议投放 3000 元 [E1]。","替代方案：自然获客","关键反证：受退款限制","止损条件：亏损即止","增量订单："+orders,"单笔贡献分：8000","新增成本分：300000"].join("\n");
    const expected = finishDelivery("mc-orchestrate",path.join(bDir,"channel.md"),content);
    const scan=await (await route("compliance").POST(req({campaignSlug:bound,filePath:"channel.md",content}))).json();
    const put=await (await route("campaigns/[slug]").PUT(req({file:"channel.md",content}),{params:{slug:bound}})).json();
    return expected.ok && expected.decision?.ok===(orders===50) && expected.decision.netContribution===100000 &&
      [scan,put.report].every(r=>r.ok && JSON.stringify(r.decision)===JSON.stringify(expected.decision));
  };
  results.scopedDecisionParity = await matchesReview(50) && await matchesReview(500);
  const claims = Array.from({length:200},(_,i)=>({
    id:"E"+(i+1),use:"directional",grade:"C",statement:"普通资料".repeat(15),counter:"仅供方向参考",
  }));
  claims.push(
    {id:"E201",grade:"A",use:"ranking",statement:"过长".repeat(4500),counter:"不可截断"},
    {id:"E202",grade:"B",use:"pricing",statement:"本次引用",counter:"非实际成交",proofs:[{at:"私人订单"}],scope:{market:"私人市场"}},
    {id:"E203",grade:"A",use:"budget",statement:"增量判定",counter:"不覆盖退款",sources:["私人来源"]},
    {id:"E204",grade:"C",use:"directional",statement:"当前文档引用",counter:"禁止外推"},
    {id:"E205",grade:"A",use:"budget",statement:{raw:"私人嵌套"},counter:"禁止外推"},
    {id:"E206",grade:"C",statement:"公开 https://example.com/research/note",counter:"详见 /Users/private/orders.csv"},
  );
  const local = path.join(workspace,"campaigns/demo/research");
  const writeLedger = (name, value) => fs.writeFileSync(path.join(local,name+".json"), JSON.stringify(value));
  writeLedger("evidence",{claims,rows:[{id:"私人原始行"}],decisions:[{id:"私人决策"}]});
  writeLedger("sources",[{locator:"/Users/private/orders.csv"}]);
  writeLedger("queries",{level:"standard",queries:[],stopReason:"私人停止原因"});
  const evidencePrompt = buildContextPrompt({prompt:"核对 [E201] [E202] [E206] 与投放预算",currentContent:"见 [E204]",
    targetFile:"channel.md",campaignSlug:"demo",engineOverride:"api"}).user;
  const raw = evidencePrompt.split("\n").find(line=>line.startsWith("[{"));
  let selected;
  try { selected=JSON.parse(raw); } catch {}
  results.largeLedger = raw?.length<=8000 && selected?.some(c=>c.id==="E202"&&c.counter==="非实际成交") &&
    selected?.some(c=>c.id==="E203"&&c.counter==="不覆盖退款") && selected?.some(c=>c.id==="E204") &&
    !selected.some(c=>c.id==="E201") && /未完整|未载入/.test(evidencePrompt) && evidencePrompt.includes("E201");
  results.hostedPrivacy = !/私人|\/Users\/private|missing evidence|campaigns\/demo|research\/(evidence|gaps|sources)|\.csv|wrong brief/.test(evidencePrompt) &&
    selected?.some(c=>c.id==="E206"&&c.statement.includes("https://example.com/research/note")&&c.counter.includes("已隐藏"));
  const {claimSummary,hideLocalPaths} = load(path.join(root,"src/lib/research-summary"));
  const dense = JSON.stringify({claims:[...claims.slice(0,200).map(c=>({...c,use:"budget",grade:"A"})),claims[201]]});
  const full = claimSummary(dense,"为 [E202] 核对投放",claims.slice(0,150).map(c=>"["+c.id+"]").join(" "),8000);
  results.explicitFirst = JSON.parse(full.json)[0].id==="E202" && full.json.length<=8000;
  const relevant = claimSummary(dense,"核对投放预算","按 [E198] 测试",8000);
  results.citedActionFirst = JSON.parse(relevant.json)[0]?.id==="E198";
  const redacted = hideLocalPaths(String.raw`/Users/example/My Files/客户原始订单.csv
C:\Company Files\客户2.csv
/data/内部/客户3.csv
.drafts/客户4.md
\\server\private\客户5.md
文档 ~/.tmp/客户6.txt，保留 https://example.org/data/docs
2026-12-01/2026-12-07，A/B 两组，每人 5 元/天。`);
  results.pathSafety = !/客户|Files|内部|private|server|\.csv|\.md|\.txt/i.test(redacted) &&
    redacted.includes("https://example.org/data/docs") && redacted.includes("A/B 两组") && redacted.includes("元/天") &&
    redacted.includes("2026-12-01/2026-12-07");
  results.ledgerLevel = research("快速市场调研") === "研究档位 standard" &&
    (await put({file,content:"机会",draft:true,researchLevel:"deep"})).status === 400 &&
    (await reopened()).content === document.content && (await reopened()).researchLevel==="standard" &&
    (await project()).researchLevel==="standard";
  // Keep every call offline while exercising the real queue, persisted task, retry route and prompt.
  load(path.join(root,"src/lib/settings")).readRawEngineConfig = () => ({settings:{mode:"cli",cliProvider:"codex"}});
  load(path.join(root,"src/lib/agent-runner")).prepareRun = body => async emit => {
    emit({type:"done",outputText:buildContextPrompt(body).user,engine:"cli"});
  };
  const enqueue = (fields) => route("tasks").POST(req({prompt:"市场调研",skillId:"mc-research",...fields}));
  const task = await (await enqueue({researchLevel:"full"})).json();
  await new Promise(resolve=>setImmediate(resolve));
  const retry = await (await route("tasks/[id]/retry").POST(req({}),{params:{id:task.id}})).json();
  await new Promise(resolve=>setImmediate(resolve));
  const persisted = (id) => JSON.parse(fs.readFileSync(path.join(workspace,".marketerclaw/tasks",id+".json"),"utf8"));
  const queuedVideo = await enqueue({prompt:"核对视频",slug:"video-demo",file:"aigc.md",skillId:"mc-aigc",mode:"video-research"});
  const videoTask = await queuedVideo.json();
  await new Promise(resolve=>setImmediate(resolve));
  results.videoQueue = queuedVideo.status===202 && videoTask.mode==="video-research" &&
    persisted(videoTask.id).output.includes("--mode video-research") &&
    (await enqueue({skillId:"mc-seo",mode:"video-research"})).status===400;
  const listed = await route("tasks").GET().json();
  results.queueResearch = [task,retry].every(t => t.researchLevel==="deep" && !t.mode &&
    persisted(t.id).output.includes("研究档位 deep") && listed.some(s=>s.id===t.id&&s.researchLevel==="deep")) &&
    retry.retryOf===task.id;
  const conflict = await enqueue({slug:"demo",researchLevel:"deep"});
  results.queueValidation = conflict.status===400 && /standard/.test((await conflict.json()).error) &&
    (await enqueue({researchLevel:"other"})).status===400 &&
    (await enqueue({mode:"landing",skillId:"mc-dtc",researchLevel:"quick"})).status===400;
  await new Promise(resolve=>setImmediate(resolve));
  const historical = await (await enqueue({slug:"demo",prompt:"快速市场调研"})).json();
  await new Promise(resolve=>setImmediate(resolve));
  writeLedger("queries",{level:"exhaustive",queries:[]});
  const staleRetry = await route("tasks/[id]/retry").POST(req({}),{params:{id:historical.id}});
  results.retryConflict = historical.researchLevel==="standard" && staleRetry.status===400 &&
    /exhaustive/.test((await staleRetry.json()).error);
  fs.writeFileSync(queriesPath,"{ damaged");
  const damaged = await reopened();
  results.damagedLedger = damaged.content===document.content && !!damaged.researchLevelWarning &&
    !!(await project()).researchLevelWarning;
  for (const name of ["queries","sources","evidence"]) fs.unlinkSync(path.join(local,name+".json"));
  const campaigns = load(path.join(root,"src/lib/campaigns"));
  const created = await route("campaigns").POST(req({slug:"coffee-demo",title:"咖啡店开业"}));
  results.projectTitle = created.ok && campaigns.getCampaign("coffee-demo")?.name === "咖啡店开业";
  await put({file:"dtc.md",content:"本地落地页草稿",draft:true});
  const card = campaigns.listCampaigns().find(c=>c.slug==="demo");
  const detail = campaigns.getCampaign("demo");
  results.resumeDraft = card.resumeStep === "dtc" && detail.resumeStep === "dtc" &&
    card.steps.dtc === "pending" && card.fileCount === detail.files.length &&
    JSON.stringify(card.steps) === JSON.stringify(detail.steps) && card.updatedAt === detail.updatedAt;
  const finish=await put({file,content:"without evidence",mode:"standard"});
  results.blocked=finish.status===422;
  results.preserved=[workspace,repo].every(base=>fs.readFileSync(path.join(base,"campaigns/demo",file),"utf8")==="prior");
  const save=await put({file:"copy.md",content:"今天的城市散步计划"});
  results.save=save.ok&&fs.existsSync(path.join(workspace,"campaigns/demo/copy.md"))&&!fs.existsSync(path.join(repo,"campaigns/demo/copy.md"));
  const scan=await route("compliance").POST(req({campaignSlug:"demo",filePath:file,content:"without evidence",mode:"standard"}));
  results.scan=scan.ok&&(await scan.json()).ok===false;
  await route("memory").PUT(req({content:"selected memory"}));
  results.memory=fs.existsSync(path.join(workspace,"memory/brand-memory.md"))&&!fs.existsSync(path.join(repo,"memory"));
  console.log(results);
  if(!Object.values(results).every(Boolean))process.exitCode=1;
}
run().finally(()=>{process.chdir(root);fs.rmSync(tmp,{recursive:true,force:true})});
