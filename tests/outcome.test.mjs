import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { outcome } from "../scripts/outcome.mjs";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),"mc-outcome-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const data = join(dir,"rates.csv"), proof = join(dir,"log.txt"), plan = join(dir,"plan.json");
  const save = (file, text) => writeFileSync(file,text);
  const input = {id:"d1",decision:"延后提醒",metric:"复购率",definition:"复购客户/入组客户",baseline:0.18,
    prediction:[0.19,0.22],observe_until:"2027-03-31",stop_if:"退订超过1%"};
  save(plan,JSON.stringify(input));
  save(proof,"发送日志摘要");
  save(data,"id,metric,observe_until,group,successes,total\nd1,复购率,2027-03-31,test,20,100\n");
  const run = (date,...args) => outcome(dir,args,new Date(date));
  return {dir,plan,proof,data,input,save,run};
}

test("record before observation, resolve once after the full UTC day, calibrate without claiming causation", t=>{
  const {plan,data,proof,run} = fixture(t);
  run("2027-01-01","record",plan);
  assert.throws(()=>run("2027-01-02","record",plan));
  assert.throws(()=>run("2027-03-31","resolve","d1",data,proof));
  const result=run("2027-04-01","resolve","d1",data,proof);
  assert.equal(result.actual,0.2);
  assert.match(result.interpretation,/不能证明因果/);
  assert.match(result.csv_sha256,/^[0-9a-f]{64}$/);
  assert.throws(()=>run("2027-04-02","resolve","d1",data,proof));
  const [row]=run("2027-04-02","calibrate");
  assert.equal(row.resolved,1);
  assert.equal(row.coverage,1);
  assert.ok(Math.abs(row.mean_error+0.005)<1e-10);
});

test("reject invalid dates, unplanned controls, missing proof, mixed cohorts and linked storage", t=>{
  const {dir,plan,data,proof,input,save,run} = fixture(t);
  assert.throws(()=>run("2027-04-01","record",plan));
  for (const bad of [{observe_until:"2027-02-29"},{prediction:[0.5,0.3]},{id:"../x"},{baseline:null}]) {
    save(plan,JSON.stringify({...input,...bad}));
    assert.throws(()=>run("2027-01-01","record",plan));
  }
  save(plan,JSON.stringify({...input,holdout:"用户随机等分"}));
  run("2027-01-01","record",plan);
  const resolve=()=>run("2027-04-01","resolve","d1",data,proof);
  assert.throws(resolve);
  const rows="id,metric,observe_until,group,successes,total\nd1,复购率,2027-03-31,test,20,100\nd1,复购率,2027-03-31,control,10,100";
  for(const bad of [rows.replace("d1","d2"), rows.replace("control","test"), rows.replace("20,100","101,100"),
    rows.replace("复购率","点击率"), rows.replace("03-31","03-30")]) {
    save(data,bad);
    assert.throws(resolve);
  }
  save(data,rows);
  save(proof,"");
  assert.throws(resolve);
  save(proof,"投放回执");
  assert.equal(resolve().control,0.1);
  const other=mkdtempSync(join(dir,"other"));
  symlinkSync(dir,join(other,".marketerclaw"));
  assert.throws(()=>outcome(other,["calibrate"]));
});
