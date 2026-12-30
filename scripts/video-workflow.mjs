#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { linkSync, lstatSync, readFileSync, readdirSync, writeFileSync, renameSync, unlinkSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { shortLinkWarnings, checkSample, locator, compareVideo, videoResearch } from "./video-research.mjs";
import { checkDeliverable } from "./check-deliverable.mjs";
import { channelBrief, productionPack } from "./video-production.mjs";
import { isMain } from "./is-main.mjs";

const hash = value => createHash("sha256").update(value).digest("hex");
const valid = s => typeof s === "string" && /^[A-Za-z][\w-]*$/.test(s);
// Keep raw attribution arrays out of every shared draft, even if pasted into the wrong form.
function rejectRaw(value) {
  if (!value || typeof value !== "object") return;
  for (const [key,child] of Object.entries(value)) {
    need(!["buyerId","receipts","phone","email"].includes(key) && !(key==="orders" && typeof child==="object"),"明细只能通过结果导入，禁止写入共享资料");
    rejectRaw(child);
  }
}
const text = s => typeof s === "string" && s.trim().length;
const stat = file => lstatSync(file, {throwIfNoEntry:false});
function need(ok, why) { if (!ok) throw Error(why); }
function read(file) {
  need(stat(file)?.isFile(), "缺少普通文件或检测到链接 " + file);
  return readFileSync(file,"utf8");
}
function json(file) {
  const raw = read(file);
  try { return JSON.parse(raw); } catch { throw Error("输入 JSON 格式错误"); }
}
function save(file, value, expected = null) {
  const tmp = file + "." + randomUUID();
  writeFileSync(tmp, JSON.stringify(value,null,2)+"\n", {flag:"wx",mode:0o600});
  try {
    need(expected === null ? !stat(file) : hash(read(file)) === expected, "文件已存在或发生并发修改");
    renameSync(tmp,file);
  } finally { if (stat(tmp)) unlinkSync(tmp); }
}

function intake(file, batch) {
  const original = stat(file) ? hash(read(file)) : null;
  const data = original ? json(file) : {policy:batch.policy, samples:[], cards:[], variants:[], plan:null, gap:"等待授权观看与标注"};
  if (batch.policy) need(isDeepStrictEqual(batch.policy,data.policy),"不能在追加样本时更改预设标准");
  videoResearch({policy:data.policy,samples:[],cards:[],variants:[],gap:"校验标准"});
  need(Array.isArray(batch.samples), "缺 samples");
  const known = new Map(data.samples.map(s=>[locator(s.source),s]));
  const ids = new Set([...data.samples,...data.cards,...data.variants,data.plan].filter(Boolean).map(x=>x.id));
  const added = [], reused = [];
  for (const raw of batch.samples) {
    const item = typeof raw === "string" ? {source:raw} : raw;
    need(text(item?.source),"缺原链接或本地摘要");
    const key = locator(item.source), old = known.get(key);
    if (old) {
      need(Object.keys(item).every(k=>k==="source" || isDeepStrictEqual(old[k],item[k])), "同源记录有差异，请核对 " + old.id);
      reused.push(old.id);
      continue;
    }
    const s = {id:"S"+hash(key).slice(0,12), platform:"未知", author:null,category:null,region:null,language:null,
      published:null,collected:new Date().toISOString(),duration:null,traffic:"unknown",type:"未知",audience:"未知",stage:"未知",
      access:"unavailable",shots:[],metrics:{views:null,impressions:null,likes:null,comments:null,shares:null},...item};
    need(valid(s.id) && !ids.has(s.id),"ID 重复或无效");
    checkSample(s);
    ids.add(s.id); added.push(s.id); known.set(key,s); data.samples.push(s);
  }
  if (added.length || !original) save(file,data,original);
  return {added,reused,shortLinkWarnings:shortLinkWarnings(data.samples),waiting:data.samples.filter(s=>!s.shots.length).map(s=>s.id)};
}

function validate(dir, file, mode) {
  const body = read(join(dir,file));
  const result = checkDeliverable(body,file,{directory:dir,mode});
  need(result.ok,result.blockers.map(b=>b.detail).join(" / "));
  return body;
}

function snapshot(dir, data) {
  const p = data.plan;
  need(p && valid(p.id),"缺实验计划");
  const draft = validate(dir,"aigc.md","video-research");
  const design = validate(dir,"analytics.md","design");
  const variant = data.variants.find(v=>v.id===p.challenger);
  const card = data.cards.find(c=>c.id===variant.card);
  const production=productionPack(data);
  return {plan:p,variant,card,cut:production.outputs.find(x=>x.id===p.cut) ?? null,
    productionIssues:production.issues.filter(x=>!p.cut || x.startsWith(p.cut+" ")),creative:hash(draft),design:hash(design),
    evidence:hash(JSON.stringify(data.samples)),
    insight:hash(read(join(dir,"insight.md"))),
    monitor:hash(read(join(dir,data.monitor==="compete.md"?"compete.md":"monitor.md"))),
    brief:hash(read(join(dir,"brief.md"))), policy:data.policy};
}

function history(root) {
  if (!stat(root)) return [];
  need(stat(root).isDirectory(),"实验目录异常");
  return readdirSync(root).filter(n=>n.endsWith(".json")).sort().map(n=>json(join(root,n)));
}

function record(dir, root, data, command, input) {
  const frozen = snapshot(dir,data);
  const p = frozen.plan, file = join(root,p.id+".json");
  const fingerprint = hash(JSON.stringify(frozen));
  if (command === "freeze") {
    need(!stat(file),"实验 ID 已冻结，下一轮请换新 ID");
    const entry = {frozen, fingerprint, frozenAt:new Date().toISOString(), observations:[]};
    save(file,entry);
    return {id:p.id,fingerprint,executionAuthorized:false};
  }
  const before = hash(read(file)), entry = json(file);
  need(entry.fingerprint === fingerprint && isDeepStrictEqual(entry.frozen,frozen),"预注册后创意、证据或设计变动，需新实验 ID");
  need(!entry.review,"该轮已复核，保留历史并新开一轮");
  if (command === "record") {
    need(input.fingerprint === fingerprint,"结果与冻结版本不匹配");
    const summary = compareVideo(data,input,dir);
    if (input.kind==="actual" && (!p.currency || ![input.control,input.variant].every(row=>row.orders.every(o=>text(o.buyerId))))) {
      summary.blockers.push("缺冻结币种或跨组买家键，仅供观察");
      summary.status="未验证";
      summary.conversionOnly=summary.deltaPerUnit=null;
    }
    const last = entry.observations.at(-1);
    if (last) {
      need(last.kind === summary.kind && last.currency === summary.currency,"禁止混入其他币种或夹具");
      need(summary.control.n >= last.control.n && summary.variant.n >= last.variant.n,"累计样本倒退");
    }
    const digest = hash(JSON.stringify(summary));
    if (last?.digest === digest) return last;
    // Source is referenced by an opaque report ID. Orders, buyer keys and free text stay outside the campaign.
    need(valid(input.reportId),"需脱敏报表编号 reportId");
    if (last) {
      summary.peekingCount = entry.observations.length;
      summary.peekingWarning = true;
    }
    entry.observations.push({...summary,digest,reportId:input.reportId,at:new Date().toISOString()});
  } else {
    const latest = entry.observations.at(-1);
    need(latest && latest.digest === input.digest,"需复核最近一版结果");
    need(["reject","inconclusive","candidate"].includes(input.outcome) &&
      ["reviewer","scope","reason","counterexample","next"].every(k=>text(input[k])),"复核须写明责任人、范围、理由、反例与下一步");
    if (input.outcome === "candidate") {
      need(latest.kind==="actual" && !latest.blockers.length,"不可将未验证结果作为候选");
      need(frozen.cut && !frozen.productionIssues.length,"成片依据不足，不得推荐复用");
      const {control:a,variant:b}=latest;
      if (p.primary === "buyers") {
        const stats = latest.conversionOnly;
        need(stats && stats.p_value < 0.05 && stats.ci[0] > 0, "购买转化率提升未达统计显著，不能作为复用候选");
      }
      if (latest.peekingWarning) need(input.peekingAdjusted === true, "多次查看结果须先校正并确认，不能直接挑选赢家");
      if (p.maxCostPerOrder !== undefined)
        need(b.costPerOrder !== null && b.costPerOrder <= p.maxCostPerOrder, "实验组单笔获客成本缺失或超过预设上限");
      const primaryImproved={
        buyers:b.buyers/b.n>a.buyers/a.n,
        orders:b.reconciliation.orders/b.n>a.reconciliation.orders/a.n,
        costPerOrder:b.costPerOrder!==null && a.costPerOrder!==null && b.costPerOrder<a.costPerOrder,
        netPerUnit:latest.deltaPerUnit>0
      }[p.primary];
      need(primaryImproved && input.authorized===true &&
        input.evidenceChecked===true && input.primaryReviewed===true && latest.variant.net>0 &&
        latest.deltaPerUnit>0,"不可将未验证或无净贡献增益的结果作为复用候选");
    }
    const {reviewer,scope,reason,counterexample,next,outcome,digest}=input;
    entry.review={reviewer,scope,reason,counterexample,next,outcome,digest,
      peekingAdjusted:latest.peekingWarning === true && input.peekingAdjusted === true,
      statisticalScope: (latest.conversionOnly ? "仅检验购买转化率。" : "本轮没有有效的购买转化率检验。") +
        "订单数、净贡献与获客成本仅作描述。多次查看的校正由人工确认，脚本未重算校正后的显著性。",
      at:new Date().toISOString(),executionAuthorized:false};
  }
  save(file,entry,before);
  return entry.review ?? entry.observations.at(-1);
}

function staleLock(raw) {
  let owner;
  try { owner = JSON.parse(raw); } catch { return true; }
  if (!Number.isSafeInteger(owner?.pid) || owner.pid <= 0 || !Number.isFinite(owner.ts) ||
      Date.now() - owner.ts > 30000) return true;
  try { process.kill(owner.pid, 0); } catch (error) { return error.code === "ESRCH"; }
  return false;
}

// Publish a complete owner atomically so concurrent readers never see an empty lock.
function acquire(lock) {
  const tmp = lock + "." + randomUUID();
  writeFileSync(tmp, JSON.stringify({pid:process.pid, ts:Date.now()}), {flag:"wx", mode:0o600});
  const owner = stat(tmp);
  try {
    try { linkSync(tmp,lock); }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      const previous = stat(lock);
      if (previous) {
        if (!staleLock(read(lock)) || stat(lock)?.ino !== previous.ino) throw error;
        unlinkSync(lock);
      }
      linkSync(tmp,lock);
    }
    return () => { if (stat(lock)?.ino === owner.ino) unlinkSync(lock); };
  } finally { unlinkSync(tmp); }
}

export function workflow(command,directory,input) {
  const dir = resolve(directory);
  need(stat(dir)?.isDirectory() && stat(dirname(dir))?.isDirectory(),"战役目录不存在或链接异常");
  if (command === "save") rejectRaw(input.data);
  if (command === "intake") rejectRaw(input);
  if (command === "channels") return channelBrief(input.platforms,input.purpose);
  const file = join(dir,"video-research.json"), root = join(dir,"video-rounds");
  if (command === "pack") {
    const data=json(file);
    videoResearch(data,dir);
    validate(dir,"aigc.md","video-research");
    return productionPack(data);
  }
  if (command === "history") return history(root).map(({frozen,observations,review})=>({
    experiment:frozen.plan.id,platform:frozen.plan.platform,traffic:frozen.plan.traffic,
    card:frozen.card.id,hypothesis:frozen.card.hypothesis,variant:frozen.variant.id,
    result:observations.at(-1) ?? null, review:review ?? null, executionAuthorized:false
  }));
  if (command === "load") {
    if (!stat(file)) return {revision:null,data:null,round:null};
    const raw = read(file), data = JSON.parse(raw);
    const entry = data.plan && history(root).find(x=>x.frozen.plan.id===data.plan.id);
    return {revision:hash(raw),data,round:entry ? {fingerprint:entry.fingerprint,
      latest:entry.observations.at(-1) ?? null, review:entry.review ?? null} : null};
  }
  need(["intake","save","freeze","record","review"].includes(command),"未知动作");
  const lock = join(dir,".video-write.lock");
  const release = acquire(lock);
  try {
    if(command==="intake") return intake(file,input);
    if(command==="save") {
      const {data,revision}=input;
      need(!stat(file) ? revision===null : revision===hash(read(file)), "请重新载入，防止覆盖并发编辑");
      const summary = videoResearch(data,dir);
      if (revision) {
        const old = json(file);
        const next = new Map(data.samples.map(s=>[s.id,locator(s.source)]));
        need(old.samples.every(s=>next.get(s.id)===locator(s.source)), "不能移除或重绑定已有来源 ID");
        need(isDeepStrictEqual(old.policy,data.policy),"修改基线标准请另开战役");
      }
      save(file,data,revision);
      return {summary,revision:hash(read(file))};
    }
    if(!stat(root)) mkdirSync(root,{mode:0o700});
    need(stat(root).isDirectory() && realpathSync(root)===join(realpathSync(dir),"video-rounds"),"实验目录异常");
    return record(dir,root,json(file),command,input);
  } finally { release(); }
}

if (isMain(import.meta.url)) {
  try {
    const [, , command, dir, input] = process.argv;
    need(dir,"Usage: video-workflow.mjs channels|intake|load|save|pack|freeze|record|review|history <campaign> [input.json]");
    console.log(JSON.stringify(workflow(command,dir,input ? json(input) : undefined),null,2));
  } catch (error) { console.error(error.message); process.exitCode=1; }
}
