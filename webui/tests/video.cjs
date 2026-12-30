// Invoke the built route directly, without binding a socket or touching the real workspace.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {tmpdir}=require("node:os");
const tmp=fs.mkdtempSync(path.join(tmpdir(),"mc-video-ui-"));
process.env.MC_WORKSPACE=tmp;
const dir=path.join(tmp,"campaigns","demo");
fs.cpSync(path.resolve(__dirname,"../../tests/fixtures/campaigns/video-demo"),dir,{recursive:true});
const post=require("../.next/server/app/api/video/route.js").routeModule.userland.POST;
async function request(action,input,slug="demo",origin="http://localhost",status=200){
  const res=await post(new Request("http://localhost/api/video",{method:"POST",
    headers:{"content-type":"application/json",host:"localhost",origin},body:JSON.stringify({slug,action,input})}));
  const data=await res.json();
  assert.equal(res.status,status,JSON.stringify(data.error));
  return data.result;
}
// Exercise the real event handlers without a DOM, a browser binary or a test-renderer dependency.
async function studioFlow() {
  const ts=require("typescript");
  const source=fs.readFileSync(path.join(__dirname,"../src/components/dashboard/video-studio.tsx"),"utf8");
  const js=ts.transpileModule(source,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
  }}).outputText;
  const state=[],effects=[],calls=[],exports={};
  let cursor=0;
  const hooks={
    useState(initial) {
      const i=cursor++;
      if (!(i in state)) state[i]=initial;
      return [state[i],next=>{state[i]=typeof next==="function"?next(state[i]):next;}];
    },
    useRef(initial) {return {current:initial};},
    useEffect(effect,deps) {
      const i=cursor++;
      if (!state[i] || deps.some((value,n)=>value!==state[i][n])) effects.push(effect);
      state[i]=deps;
    },
  };
  const fetch=async(url,options)=>{
    assert.equal(url,"/api/video");
    calls.push(JSON.parse(options.body));
    return post(new Request("http://localhost/api/video",{...options,headers:{...options.headers,host:"localhost",origin:"http://localhost"}}));
  };
  Function("exports","require","fetch","window",js)(exports,id=>id==="react"?hooks:
    id==="./use-submit-task"?{useSubmitTask:()=>({})}:require(id),fetch,{confirm:()=>true});
  const findAll=node=>Array.isArray(node)?node.flatMap(findAll):
    node?.props?[node,...findAll(node.props.children)]:[];
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  function render() {
    cursor=0;
    const nodes=findAll(exports.VideoStudio({campaigns:[],initial:"",initialSlug:"studio",close(){}}));
    while(effects.length) effects.shift()();
    return nodes;
  }
  const find=(type,predicate)=> {
    const el=render().find(n=>n.type===type && predicate(n.props));
    assert.ok(el,`Missing ${type} ${predicate}`);
    return el.props;
  };
  const click=async text=>{
    const button=find("button",p=>p.children===text);
    assert.ok(!button.disabled,text);
    button.onClick();
    await tick();
  };
  fs.mkdirSync(path.join(tmp,"campaigns","studio"));
  render();
  await tick();
  assert.equal(calls.at(-1).action,"load");
  find("input",p=>p.type==="checkbox").onChange({target:{checked:true}});
  find("textarea",p=>p.placeholder).onChange({target:{value:"https://youtu.be/demo/"}});
  await click("战役资料");
  find("input",p=>p.step==="any").onChange({target:{value:"1.8",valueAsNumber:1.8}});
  await click("追加样本");
  assert.equal(calls.at(-2).input.policy.minRatio,1.8);
  await click("追加样本");
  assert.deepEqual(calls.slice(-4).map(r=>r.action),["intake","load","intake","load"]);
  assert.ok(!calls.at(-2).input.policy);
  assert.equal((await request("load",null,"studio")).data.samples.length,1);
  find("select",p=>p["aria-label"]==="选择战役").onChange({target:{value:"demo"}});
  render();
  await tick();
  assert.equal(calls.at(-1).slug,"demo");
  await click("实验与复核");
  await click("冻结实验");
  const frozen=(await request("load")).round;
  const report=JSON.parse(fs.readFileSync(path.join(dir,"results.fixture.json")));
  const file=new File([JSON.stringify({...report,reportId:"Upload",fingerprint:"stale"})],"report.json");
  find("input",p=>p.accept===".json").onChange({target:{files:[file]}});
  find("input",p=>p.type==="checkbox").onChange({target:{checked:true}});
  await click("导入脱敏结果");
  assert.equal(calls.at(-2).input.fingerprint,frozen.fingerprint);
  report.control.n++;
  const update=new File([JSON.stringify({...report,reportId:"Update"})],"report.json");
  find("input",p=>p.accept===".json").onChange({target:{files:[update]}});
  find("input",p=>p.type==="checkbox").onChange({target:{checked:true}});
  await click("导入脱敏结果");
  const observed=(await request("load")).round.latest;
  assert.equal(observed.peekingCount,1);
  const checkboxes=render().filter(n=>n.type==="input" && n.props.type==="checkbox");
  assert.equal(checkboxes.length,2);
  checkboxes[1].props.onChange({target:{checked:true}});
  const inputs=render().filter(n=>n.type==="input" && !n.props.type && !n.props.placeholder);
  assert.equal(inputs.length,5);
  for(let i=0;i<inputs.length;i++){
    render().filter(n=>n.type==="input" && !n.props.type && !n.props.placeholder)[i].props.onChange({target:{value:"reviewed"}});
  }
  await click("提交复核");
  assert.equal(calls.at(-2).input.digest,observed.digest);
  assert.equal(calls.at(-2).input.peekingAdjusted,true);
  assert.equal((await request("load")).round.review.outcome,"inconclusive");
}
(async()=>{
  await request("load",null,"demo","https://foreign.example",403);
  await request("load",null,"../escape",undefined,422);
  const platforms=await request("platforms",null,"");
  assert.deepEqual(platforms,["抖音","小红书","B站","微信视频号","TikTok","Instagram Reels","Facebook Reels","YouTube Shorts"]);
  assert.equal((await request("channels",{platforms,purpose:"paid"},"")).length,8);
  const blank=path.join(tmp,"campaigns","blank");
  fs.mkdirSync(blank);
  assert.equal((await request("load",null,"blank")).data,null);
  const policy={standard:"同账号同窗口",days:30,hours:24,min:5,minRatio:1.5};
  const samples=["https://youtu.be/item/"];
  assert.equal((await request("intake",{policy,samples},"blank")).added.length,1);
  assert.equal((await request("intake",{samples},"blank")).reused.length,1);
  const loaded=await request("load",null,"blank");
  assert.equal(loaded.data.samples.length,1);
  assert.deepEqual(loaded.data.policy,policy);
  assert.ok(loaded.revision);
  const state=await request("load");
  assert.equal(state.round,null);
  const saved=await request("save",state);
  assert.equal(saved.summary.status,"未验证");
  assert.equal((await request("pack")).outputs.length,2);
  const freeze=await request("freeze");
  const round=(await request("load")).round;
  assert.equal(round.fingerprint,freeze.fingerprint);
  assert.equal(round.latest,null);
  const input={...JSON.parse(fs.readFileSync(path.join(dir,"results.fixture.json"))),reportId:"Test1",fingerprint:round.fingerprint};
  const entry=await request("record",input);
  assert.equal(entry.status,"未验证");
  assert.equal((await request("load")).round.latest.digest,entry.digest);
  input.control.n++;
  const next=await request("record",input);
  const latest=(await request("load")).round.latest;
  assert.equal(latest.digest,next.digest);
  assert.equal(latest.peekingWarning,true);
  await request("review",{outcome:"inconclusive",reviewer:"Test",scope:"demo",reason:"fixture",next:"retest",counterexample:"S2",digest:latest.digest});
  assert.equal((await request("load")).round.review.outcome,"inconclusive");
  const history=await request("history");
  assert.equal(history[0].review.outcome,"inconclusive");
  assert.ok(!JSON.stringify(history).includes("demo-a"));
  fs.rmSync(path.join(dir,"video-rounds"),{recursive:true});
  await studioFlow();
  console.log("Video API passed");
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
