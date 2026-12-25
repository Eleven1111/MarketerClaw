"use client";

import { useEffect, useRef, useState } from "react";
import { ReportUpload } from "../report-upload";
import { eventRows, guides, growthPrompt, localInput, type Mode, type Values } from "@/lib/growth";
import { useWorkspaceUI } from "@/components/layout/app-shell";
import { useSubmitTask } from "./use-submit-task";
import { cn } from "@/lib/utils";

type Summary = { headline: string; lines: string[] };
const percent = (rate:number|null) => rate === null ? "待观察" : Number((rate*100).toFixed(2))+"%";
const yuan = (amount:number) => "¥"+(amount/100).toFixed(2);

function summarize(mode:Mode, data:Record<string,any>): Summary {
  if (mode === "voice") return {headline:"原文里找到了这句话", lines:[
    ...Object.entries(data.records[0]).map(([k,v]) => k+" · "+v),
    "请再核对上下文。逐字匹配无法判断引语是否改变原意。",
  ]};
  if (mode === "activation") return {headline:"按时走完全部步骤的比例 "+percent(data.activationRate), lines:[
    `注册 ${data.registered} 人，满观察期 ${data.mature} 人，按时完成 ${data.activated} 人，待观察 ${data.pending} 人`,
    data.medianMinutesToValue == null ? "还没有人按时完成全部步骤" : `从注册到完成的用时中位数为 ${Number(data.medianMinutesToValue.toFixed(2))} 分钟`,
    ...data.funnel.slice(1).map((s:{event:string;reached:number;lossRate:number|null}) =>
      `${s.event} · 按顺序完成 ${s.reached} 人，从上一步到这一步流失 ${percent(s.lossRate)}`),
  ]};
  if (mode === "pricing") return {
    headline:data.decision === "blocked" ? "暂不能判定" : data.decision === "review" ? "套餐 B 人均剩得更多，建议复查" : "建议维持套餐 A",
    lines:[...data.blockers.map((reason:string) => reason
      .replace("分流异常 SRM","两组实际人数与计划比例相差太大")
      .replace("护栏未通过或未核验","请确认其他预设指标是否达标")
      .replace("观察窗口未成熟","尚未确认观察期已结束")
      .replace("需确认随机单位与原始分组","请确认已按用户随机分组")
      .replace("未达预定样本量","还没达到计划人数")), ...[data.control,data.variant].map(arm =>
      `套餐 ${arm.plan} · 付款比例 ${percent(arm.buyers/arm.n)}，人均剩余 ${yuan(arm.perUnit)}`), "人均剩余只扣了退款和变动成本，仅供参考。付款比例更高也不能证明利润一定更高。"],
  };
  return {headline:data.decision === "pending" ? "等待观察期和成本确认" : data.decision === "stop" ? "建议停止本轮试点" : "成本达标，建议人工复核",
    lines:["每条合格线索对应一位符合跟进条件的意向客户，不代表已成交。",`开始使用的人里，拿到结果的占 ${percent(data.completionRate)}，成为合格线索的占 ${percent(data.qualifiedRate)}`,
      data.costPerQualified == null ? (data.decision === "stop" ? "没有合格线索" : "暂不估算成本") : "每条合格线索成本 "+yuan(data.costPerQualified)]};
}

export function GrowthDialog({mode, close, initial = ""}:{mode:Mode; close:()=>void; initial?:string}) {
  const ref = useRef<HTMLDialogElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const guide = guides[mode];
  const local = mode !== "landing" && mode !== "alternatives";
  const {engineLabel} = useWorkspaceUI();
  const {submit,submitting,error} = useSubmitTask();
  const [draft, setDraft] = useState<Values>({});
  const [sample, setSample] = useState<Values|null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [summary, setSummary] = useState<Summary|null>(null);
  const values = sample ?? draft;
  const locked = busy || submitting;
  useEffect(()=>{
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  },[]);
  useEffect(()=>{
    if (summary || failure) output.current?.scrollIntoView({block:"nearest"});
  },[summary,failure]);
  function resetOutput() {setSummary(null); setFailure("");}
  async function run() {
    if (locked) return;
    resetOutput();
    if (guide.fields.some(([key,label]) => !label.includes("选填") && !values[key]?.trim())) {
      setFailure("请补齐资料，不能只输入空格");
      return;
    }
    if (!local) {
      const prompt = growthPrompt(mode,values,!!sample) + (!sample && initial ? "\n补充需求："+initial : "");
      if (prompt.length > 32000) return setFailure("资料和补充需求过长，请精简后再提交。");
      if (await submit({prompt,topic:guide.title+" · "+values[guide.fields[0][0]],scenario:"custom",skillId:guide.skill})) close();
      return;
    }
    setBusy(true);
    try {
      const input = localInput(mode,values,confirmed);
      const payload = JSON.stringify({mode,input});
      if (new TextEncoder().encode(payload).length > 256 * 1024) throw Error("资料超过 256 KiB，请缩小分析范围。");
      const res = await fetch("/api/growth",{method:"POST",headers:{"Content-Type":"application/json"},
        body:payload});
      const body = await res.json();
      if (!res.ok) {
        const hint = mode === "activation" ? "请从注册开始列出步骤，核对操作名称、UTC 时间和截止时间。"
          : mode === "pricing" ? "请检查分配人数、付款人数和金额，退款不能高于实收。"
          : "人数应按开始、获得结果、自愿留资、合格逐步减少或持平，成本上限须大于零。";
        throw Error(res.status === 422 && mode !== "voice" ? hint : body.error);
      }
      const result = summarize(mode,body.result);
      const next = mode === "voice" ? "发布前核实引用授权，并保留原始出处。"
        : mode === "activation" ? "先检查流失最多的步骤是否漏记了操作，再观察用户在哪里卡住。"
        : mode === "pricing" ? (body.result.blockers.length ? "先解决上面的数据问题，再比较两组收益。" : "核对退款和履约成本，再决定是否调整套餐。")
        : body.result.decision === "pending" ? "等观察期结束并核对全部成本后再计算。"
        : Number(values.cap)>0 ? `按本轮成本，至少需要 ${Math.max(1, Math.ceil(Math.round(Number(values.cost)*100)/Math.round(Number(values.cap)*100)))} 条合格线索才能达标。先核实线索质量，再决定是否继续。`
        : "核实每条线索的成本上限后再决定是否继续。";
      setSummary({...result,lines:[...result.lines,"下一步 · "+next]});
    } catch(e) {setFailure(e instanceof Error ? e.message : "本地分析失败");}
    finally {setBusy(false);}
  }
  return <dialog ref={ref} onClick={e=>{if(e.target===ref.current && !locked) close();}} aria-labelledby="growth-title" onCancel={e=>{e.preventDefault(); if(!locked) close();}}
    className="m-auto max-h-[90dvh] w-[min(94vw,640px)] rounded-3xl bg-paper-card text-ink shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-sm">
    <form onSubmit={e=>{e.preventDefault(); void run();}} className="flex max-h-[90dvh] flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4 sm:px-7">
        <div>
          <p className="text-xs font-medium text-vermilion-deep">{local ? "本机处理 · 不调用 AI" : "AI 起草 · "+engineLabel}</p>
          <h2 id="growth-title" className="mt-1 font-serif text-2xl font-semibold">{guide.title}</h2>
        </div>
        <button type="button" aria-label="关闭" disabled={locked} className="btn-ghost h-9 w-9 text-xl" onClick={close}>×</button>
      </div>
      <div className="min-h-0 overflow-y-auto px-5 py-4 sm:px-7">
        <p className="text-sm leading-6 text-ink-soft">{guide.outcome}</p>
        {!sample && initial && <p className="mt-2 break-words text-sm">{local ? "当前问题" : "补充需求"} · {initial}</p>}
        <fieldset hidden={!!summary} disabled={locked || !!summary} className="mt-4 min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-sm">{sample ? "模拟数据 · 可修改" : "填写资料"}</strong>
            <button type="button" className="text-sm font-medium text-vermilion-deep hover:underline"
              onClick={()=>{resetOutput(); setConfirmed(!sample); setSample(sample ? null : Object.fromEntries(guide.fields.map(([key,,example])=>[key,example])));}}>
              {sample ? "返回我的资料" : "填入示例"}
            </button>
          </div>
          {!sample && guide.fields.map(([key,,,type]) => type === "area" && (
            <div className="mb-3" key={key}>
              <ReportUpload disabled={locked} onBusy={setBusy} onError={setFailure}
                material={mode === "activation" ? undefined : mode === "voice" ? "上传访谈记录" : mode === "landing" ? "上传网页截图" : "上传产品对比资料"}
                limit={local ? 256 * 1024 : 32000}
                onImport={text => {
                  const content = mode === "activation" ? eventRows(text) : text;
                  const next = {...draft, [key]: [draft[key],content].filter(Boolean).join("\n")};
                  if (!local && growthPrompt(mode,next,false).length + initial.length > 32000) throw Error("合并后资料过长，请精简后重新上传。");
                  resetOutput();
                  setConfirmed(false);
                  setDraft(next);
                }}/>
              <p className="mt-1 text-xs leading-5 text-ink-muted">
                {mode === "activation" ? "按用户代号、操作名、UTC 时间三列排列，可含表头。" : mode === "landing" ? "AI 只收到文字，请补充按钮位置和页面布局。" : mode === "voice" ? "上传前请先删除个人信息。" : "请补充出处和核验日期。"}
                导入的内容会追加到下方文本框，可核对修改。
              </p>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            {guide.fields.map(([key,label,example,type])=>{
              const arm = mode==="pricing" && key!=="target";
              const props = {
                className:"mt-1 block w-full rounded-xl border border-hairline-strong bg-white px-3 py-2 text-sm text-ink placeholder:text-stone-muted focus:border-vermilion focus:outline-none",
                required:!label.includes("选填"), value:values[key]??"", placeholder:example,
                onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
                  resetOutput();
                  if (mode === "voice" || (sample && guide.confirmation)) setConfirmed(false);
                  (sample ? setSample : setDraft)({...values,[key]:e.target.value});
                },
              };
              return <label key={key} className={cn("min-w-0 text-[13px] text-ink-soft", !arm && mode!=="free-tool" && "col-span-2")}
                style={arm ? {gridColumn:key[0]==="A"?1:2,gridRow:Number(key[1])+2} : undefined}>
                {arm ? key[0]+" · " : ""}{label}
                {type==="area" ? <textarea {...props} rows={mode==="activation"?6:3}/> :
                  <input {...props} type={type??"text"} min={type==="number"?0:undefined} step={label.includes("元")?"0.01":undefined}/>}
              </label>;
            })}
          </div>
          {guide.confirmation && <label className="mt-4 flex items-start gap-2 text-[13px] text-ink-soft">
            <input type="checkbox" required={mode==="voice"} checked={confirmed} className="mt-1 accent-vermilion"
              onChange={e=>{resetOutput();setConfirmed(e.target.checked);}}/>{guide.confirmation}
          </label>}
        </fieldset>
        <div ref={output} aria-live="polite">
          {(failure || error) && <p role="alert" className="mt-3 text-sm text-vermilion-deep">{failure || error}</p>}
          {summary && <div className="mt-4 space-y-1.5 break-words rounded-xl bg-paper-warm p-4 text-sm">
            <p className="text-xs text-ink-muted">{sample ? "模拟数据 · 仅供练习" : "我的结果"} · 关闭前可下载留存</p>
            <strong className="block text-lg">{summary.headline}</strong>
            {summary.lines.map((line,i)=><p key={i}>{line}</p>)}
          </div>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-hairline px-5 py-4 sm:px-7">
        {summary ? <>
          <button type="button" className="btn-ghost" onClick={()=>{resetOutput();if(sample){setSample(null);setConfirmed(false);}}}>{sample?"用我的数据":"修改资料"}</button>
          <a className="btn-vermilion" download={guide.title+".txt"}
            href={"data:text/plain;charset=utf-8,"+encodeURIComponent([guide.title,sample?"模拟数据 · 仅供练习":"我的结果",summary.headline,...summary.lines].join("\n"))}>下载结果</a>
        </> : <>
        <span className="text-xs text-ink-muted">{local ? "关闭后不保存" : "提交后在任务中心查看"}</span>
        <button disabled={locked} className="btn-vermilion shrink-0 disabled:opacity-50">
          {locked ? "处理中…" : local ? (mode==="voice"?"核对原话":"计算结果") : "让 AI 起草 →"}
        </button>
        </>}
      </div>
    </form>
  </dialog>;
}
