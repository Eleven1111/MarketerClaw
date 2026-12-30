import { readFileSync } from "node:fs";
import { assessAiAsset, referenceFiles } from "./check-compliance-refs.mjs";

export const VIDEO_PLATFORMS = Object.freeze(["抖音", "小红书", "B站", "微信视频号", "TikTok", "Instagram Reels", "Facebook Reels", "YouTube Shorts"]);

export function channelBrief(names, purpose) {
  if (!Array.isArray(names) || !names.length || !["paid","organic","recommended"].includes(purpose)) throw Error("需指定渠道和分发方式");
  const ref = referenceFiles("mc-content").find(x=>x.topic==="platform-specs-2026");
  const doc = ref && JSON.parse(readFileSync(ref.filePath,"utf8"));
  return [...new Set(names)].map(platform=>{
    if (!VIDEO_PLATFORMS.includes(platform)) throw Error("不支持该目标渠道");
    const record = doc?.records.find(x=>x.subject===platform);
    if (!record?.fields?.safeZone || !record.fields.organicCTA || !record.fields.paidCTA) return {platform,purpose,notice:"缺 mc-content 平台规格目录，需人工核验官方规则"};
    const f = record.fields;
    return {platform,purpose,editing:f.safeZone,conversion:purpose==="paid" ? f.paidCTA : f.organicCTA,
      fields:f,sources:record.sources.map(id=>doc.sources[id]),last_verified:doc.last_verified,
      verify:"核对投放地区、账号权限和实际版位。推荐流单列统计，不能据此推断因果。"};
  });
}

// Only metadata and consistency can be checked here. Rights and factual claims need review.
export function productionPack(data) {
  const cuts=data.productions ?? [];
  if (!Array.isArray(cuts)) throw Error("productions 须为数组");
  const issues=[], seen=new Set(), byID=new Map();
  const policy=referenceFiles("mc-review").find(x=>x.topic==="ai-content");
  const doc=policy && JSON.parse(readFileSync(policy.filePath,"utf8"));
  const material = s => typeof s==="string" && s.trim().length>0;
  const outputs=cuts.map(c=>{
    const v=data.variants.find(x=>x.id===c.variant);
    if(!v || typeof c.id!=="string" || !/^[A-Za-z][\w-]*$/.test(c.id ?? "") || byID.has(c.id)) throw Error("交付编号重复或创意不存在");
    byID.set(c.id,c);
    const [guide]=channelBrief([c.platform],c.traffic);
    const key=JSON.stringify([c.variant,c.platform,c.traffic,c.market,c.language]);
    if(seen.has(key)) throw Error("同版本同市场重复交付");
    seen.add(key);
    for(const f of ["market","language","cover","cta","label","placement","rights","brand","cost","limitations"])
      if(!material(c[f])) throw Error(c.id+" 缺 "+f);
    const block = msg=>issues.push(c.id+" "+msg);
    if(guide.notice) block(guide.notice);
    if(!Array.isArray(c.shots)||!c.shots.length) throw Error(c.id+" 缺分镜");
    let cursor=0, hasProof=false, ai=false;
    for(const shot of c.shots){
      if(shot.start!==cursor || !Number.isFinite(shot.end) || shot.end<=cursor ||
        !["real","generated","graphic"].includes(shot.kind) ||
        !["visual","voice","caption","sound","direction","rights"].every(f=>material(shot[f])))
        throw Error(c.id+" 分镜时间不连续、缺拍摄指令或素材来源");
      cursor=shot.end;
      if(shot.proof===true) {
        if(shot.kind!=="real") throw Error(c.id+" 证明镜头必须实拍");
        hasProof=true;
        if(!material(shot.source)||shot.verified!==true) block("证据待拍或待核");
      }
      if(shot.kind==="generated"){
        ai=true;
        if(!material(shot.prompt)||!material(shot.model)) throw Error(c.id+" 生成镜头缺模型或提示词");
        if(!doc) block("缺 mc-review 标识规则，需人工核验");
        else if(assessAiAsset(doc,{...shot.asset,generated:true}).findings.length) block("合成素材未通过现有合规检查");
        if(shot.asset?.metadataPreserved!==true) block("隐式标识待核");
      }
    }
    if(!hasProof) block("缺实证镜头");
    for (const topic of ["placement","disclosure",...(ai?["model"]:[])]) {
      const r=c.checks?.[topic];
      if(!r || !material(r.url) || !URL.canParse(r.url) || new URL(r.url).protocol!=="https:" ||
        !/^\d{4}-\d\d-\d\d$/.test(r.date) || !Number.isFinite(Date.parse(r.date)) ||
        new Date(r.date).toISOString().slice(0,10)!==r.date || Date.parse(r.date)>Date.now() ||
        !material(r.scope) || r.officialReviewed!==true) block(topic+" 官方资料待核");
    }
    if(c.rightsChecked!==true || c.budgetChecked!==true) block("授权或成本待核");
    return {...c,reason:v.reason,card:v.card,duration:cursor,guide};
  });
  const active=data.plan && outputs.find(c=>c.id===data.plan.cut);
  if(data.plan?.cut && (!active || active.variant!==data.plan.challenger || active.platform!==data.plan.platform || active.traffic!==data.plan.traffic))
    throw Error("实验与交付版本不匹配");
  if(!outputs.length) issues.push("未提供平台成片资料");
  return {outputs,issues,attestationNote:"verified、rightsChecked、budgetChecked 和 officialReviewed 均为人工声明，未通过外部签名或密码学验证。",status:issues.length?"待补资料":"待人工审片",executionAuthorized:false};
}
