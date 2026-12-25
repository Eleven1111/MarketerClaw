"use client";

import { useEffect, useState } from "react";
import { guides, localInput } from "@/lib/growth";

const example = Object.fromEntries(guides["free-tool"].fields.map(([key,,value]) => [key,value]));

// Keep the walkthrough on the same calculator as a user's own report.
export function FirstRun({start}: {start:()=>void}) {
  const [count,setCount] = useState(Number(example.qualified));
  const [answer,setAnswer] = useState<{count:number; cost:number; stop:boolean}>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    const timer = setTimeout(async()=>{
      try {
        const input = localInput("free-tool",{...example, qualified:String(count)},true);
        const res = await fetch("/api/growth", {method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({mode:"free-tool",input}), signal:controller.signal});
        if (!res.ok) throw Error();
        const {result} = await res.json();
        if (!controller.signal.aborted) {
          setAnswer({count,cost:result.costPerQualified/100,stop:result.decision==="stop"});
          setFailed(false);
        }
      } catch { if (!controller.signal.aborted) setFailed(true); }
    },90);
    return ()=>{ clearTimeout(timer); controller.abort(); };
  },[count]);
  return <aside className="relative overflow-hidden rounded-3xl bg-[#183f34] px-6 py-5 text-white shadow-editorial sm:px-7" aria-label="首次体验">
    <svg aria-hidden viewBox="0 0 144 100" fill="none" className="pointer-events-none absolute -right-3 -top-2 w-32 text-[#c7e4bd]/20">
      {Array.from({length:10},(_,i)=><path key={i} d={`M0 ${80-i*4} Q55 ${110-i*6} 80 ${53-i*4} T150 ${30-i*5}`} stroke="currentColor"/>)}
    </svg>
    <div className="flex items-center gap-2 text-xs text-[#c2e6c9]"><span className="h-1.5 w-1.5 rounded-full bg-[#caf089]"/>新手试算 · 模拟数据</div>
    <h2 className="mt-2 font-serif text-[22px] font-semibold">花 300 元获客，划算吗？</h2>
    <p className="mt-1 text-[13px] leading-6 text-white/80">每条合格线索最多花 60 元。拖动滑块试试。</p>
    <label className="mt-4 flex items-center justify-between text-sm" htmlFor="pilot-count">符合条件的客户<span className="font-mono text-base text-[#d9f5ad]">{count} 人</span></label>
    <input id="pilot-count" type="range" min="1" max="10" value={count} onChange={e=>setCount(Number(e.target.value))}
      className="block h-7 w-full cursor-pointer accent-[#d9f5ad]"/>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/20 pt-3">
      <p aria-live="polite" className="text-sm font-medium">{failed ? "暂时无法试算" : answer?.count===count ?
        `每条 ${Number(answer.cost.toFixed(2))} 元 · ${answer.stop?"超出预算":"成本达标"}` : "计算中…"}</p>
      <button type="button" onClick={start} className="py-1 text-[13px] text-[#d9f5ad] hover:underline">用我的数据算 →</button>
    </div>
  </aside>;
}
