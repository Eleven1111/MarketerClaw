// After npm run build. No API keys, external model calls, or writes outside temporary storage.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-production-'));
process.env.MC_WORKSPACE = tmp;
process.env.NODE_ENV = 'production';
const app = require('next')({ dev:false });
const server = http.createServer(app.getRequestHandler());
async function run() {
  await app.prepare();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:'+server.address().port+'/api/';
  async function request(path, method='GET', body, status=200) {
    const res = await fetch(base+path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const text=await res.text();
    assert.equal(res.status, status, path+' '+text.slice(0,160));
    return JSON.parse(text);
  }
  const slug = 'test-' + require('node:crypto').randomUUID();
  const endpoint = 'campaigns/'+slug;
  assert.equal((await request('dispatch','POST',{prompt:'市场进入'})).researchLevel,'deep');
  await request('campaigns','POST',{slug,title:'工作区测试',goal:'市场进入',platforms:['微信']},201);
  assert.match(fs.readFileSync(path.join(tmp,endpoint,'brief.md'),'utf8'), /研究档位 deep/);
  for (const file of ['copy.md','poster.html','content/微信.md']) {
    const doc = {file,content:file.endsWith('html')?'<h1>城市散步</h1>':'城市散步'};
    await request(endpoint,'PUT',{...doc,draft:true});
    const listing = await request(endpoint);
    assert.ok(listing.files.some(f=>f.path==='.drafts/'+file&&f.draft));
    assert.equal((await request(endpoint+'?file='+encodeURIComponent('.drafts/'+file))).content,doc.content);
    await request(endpoint,'PUT',doc);
    assert.equal((await request(endpoint+'?file='+encodeURIComponent(file))).content,doc.content);
    assert.ok(!(await request(endpoint)).files.some(f=>f.draft));
  }
  const claims = await request("compliance","POST",{content:"七天根治糖尿病 [实测·口述]"});
  assert.equal(claims.ok,true);
  assert.match(claims.checks.claims,/有风险/);
  assert.match(claims.checks.evidence,/未核验/);
  assert.ok(claims.findings.some(f=>f.category==="宣传宣称初筛"));
  const research = {file:'research.md',content:'缺失台账'};
  const report = await request(endpoint,'PUT',research,422);
  assert.ok(report.blockers.some(i=>i.type==='research'));
  assert.equal((await request('compliance','POST',{campaignSlug:slug,filePath:research.file,content:research.content})).ok,false);
  assert.ok(!fs.existsSync(path.join(tmp,endpoint,research.file)));
  await request(endpoint,'PUT',{file:'strategy.md',content:'核心传播主张 信息屋 竞品差异化 阶段节奏 预算分配'},422);
  const risk = { file:"channel.md", content:"建议投放 3000 元。" };
  const result = await request(endpoint,"PUT",risk);
  assert.equal(result.report.decision.ok, false);
  const scan = await request("compliance","POST",{campaignSlug:slug,filePath:risk.file,content:risk.content});
  assert.ok(scan.findings.some(f=>f.category.includes("暂缓采用")));
  for (const [file,mode] of [["dtc.md","landing"],["seo.md","alternatives"]]) {
    const doc = {file,content:"尚缺专项对照表"};
    await request(endpoint,"PUT",{...doc,mode,draft:true});
    assert.equal((await request(endpoint+"?file=.drafts/"+file)).mode,mode);
    const invalid = await request(endpoint,"PUT",doc,422);
    assert.ok(invalid.blockers.some(b=>b.type==="mode-field"));
  }
  // Security guards: cross-origin 403, non-JSON 415, CSP sandbox on raw=1 HTML.
  for (const [ep, method, body] of [
    ['settings','POST',{mode:'cli'}],
    ['agent/run','POST',{prompt:'hi'}],
    ['memory','PUT',{content:'x'}],
    [endpoint,'PUT',{file:'copy.md',content:'x',draft:true}],
  ]) {
    const r = await fetch(base+ep,{method,headers:{'content-type':'application/json','origin':'https://evil.example'},body:JSON.stringify(body)});
    assert.equal(r.status, 403, 'expected 403 for foreign origin on '+ep);
  }
  const nonJson = await fetch(base+'settings',{method:'POST',headers:{'content-type':'text/plain'},body:'{}'});
  assert.equal(nonJson.status, 415, 'expected 415 for text/plain on settings');
  const rawHtml = await fetch(base+endpoint+'?file=poster.html&raw=1');
  assert.equal(rawHtml.status, 200);
  assert.match(rawHtml.headers.get('content-security-policy') || '', /sandbox/);
  await request(endpoint,'PUT',{file:'../copy.md',content:'no',draft:true},400);
  console.log("Production HTTP smoke passed: dispatch, create, 3 draft/reopen/finish flows, research gate, strategy gate, security guards, traversal.");
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{ server.close(); await app.close(); fs.rmSync(tmp,{recursive:true,force:true}) });
