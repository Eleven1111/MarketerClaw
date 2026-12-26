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
  for (const name of ["skill-contract","check-deliverable","research","campaign-context","skill-registry"]) {
    const file = path.resolve(root, "../scripts", name+".mjs");
    modules.set(file, await import(file));
  }
  const buildContextPrompt = body => load(path.join(root,"src/lib/agent-runner")).buildContextPrompt(body);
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
  for (const [targetFile, mode] of [["dtc.md","landing"],["seo.md","alternatives"]]) {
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
  if(Object.values(results).includes(false))process.exitCode=1;
}
run().finally(()=>{process.chdir(root);fs.rmSync(tmp,{recursive:true,force:true})});
