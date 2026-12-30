"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { TaskDetail, TaskStatus, TaskSummary } from "@/lib/task-types";
import { researchLevelNames, WORKFLOW_STEPS, type CampaignDetail } from "@/lib/types";
import { parseCopies } from "@/lib/copy-variants";
import { campaignTitle } from "@/lib/campaign-title";
import { cn, relativeTime } from "@/lib/utils";

const filters = ["全部", "运行中", "排队", "已完成", "异常", "已取消"] as const;
const labels: Record<TaskStatus, string> = {
  running: "运行中", queued: "排队", succeeded: "已完成",
  failed: "失败", interrupted: "已中断", cancelled: "已取消",
};
const scenarios = { custom: "营销 Agent", copy: "内容创作", poster: "商业海报" };
const readKey = "mc:read-tasks";
const active = (t: TaskSummary) => t.status === "queued" || t.status === "running";
const failed = (t: TaskSummary) => t.status === "failed" || t.status === "interrupted";
const unread = (t: TaskSummary, read: string[]) =>
  !active(t) && t.status !== "cancelled" && !read.includes(t.id);

function Elapsed({ task }: { task: TaskSummary }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (task.finishedAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [task.finishedAt]);
  const end = task.finishedAt ? Date.parse(task.finishedAt) : now;
  const seconds = Math.max(0, Math.floor((end - Date.parse(task.startedAt || task.createdAt)) / 1000));
  const label = task.status === "queued" ? "已等待" : task.finishedAt ? "耗时" : "已运行";
  return <span className="tabular-nums">{label} {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>;
}

function Status({ task }: { task: TaskSummary }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium",
      failed(task) ? "bg-vermilion-soft text-vermilion-deep" :
      task.status === "succeeded" ? "bg-verdigris-soft text-verdigris" :
      task.status === "running" ? "bg-verdigris-soft text-verdigris" : "bg-paper-warm text-ink-muted")}>
      <span className={cn("size-1.5 rounded-full bg-current", task.status === "running" && "animate-pulse")} />
      {labels[task.status]}
    </span>
  );
}

export interface TaskCenterHandle {
  notifyTaskSubmitted: (task: TaskSummary) => void;
}

export const TaskCenter = forwardRef<TaskCenterHandle>(function TaskCenter(_, ref) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null);
  const [open, setOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<typeof filters[number]>("全部");
  const [read, setRead] = useState<string[]>([]);
  const [notice, setNotice] = useState<TaskSummary | null>(null);

  const notifyTaskSubmitted = useCallback((task: TaskSummary) => {
    setNotice(task);
  }, []);
  useImperativeHandle(ref, () => ({ notifyTaskSubmitted }), [notifyTaskSubmitted]);

  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(readKey) || "[]");
      if (Array.isArray(ids)) setRead(ids);
    } catch { /* Storage may be disabled. */ }
    let previous: TaskSummary[] | undefined;
    const source = new EventSource("/api/tasks/events");
    source.onmessage = (event) => {
      const next: TaskSummary[] = JSON.parse(event.data);
      const running = new Set(previous?.filter(active).map(t => t.id));
      const done = next.find(t => running.has(t.id) && !active(t) && t.status !== "cancelled");
      if (done) setNotice(done);
      previous = next;
      setTasks(next);
      setOffline(false);
    };
    source.onerror = () => setOffline(true);
    return () => source.close();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5500);
    return () => clearTimeout(timer);
  }, [notice]);

  const current = tasks?.find(t => t.id === selected);
  useEffect(() => {
    if (!current || !unread(current, read)) return;
    const ids = [current.id, ...read].slice(0, 500);
    setRead(ids);
    try { localStorage.setItem(readKey, JSON.stringify(ids)); } catch { /* Session only. */ }
  }, [current, read]);

  function show(id: string | null) {
    setSelected(id);
    setFilter("全部");
    setNotice(null);
    setOpen(true);
    dialog.current?.showModal();
  }

  const count = tasks?.filter(active).length ?? 0;
  const newCount = tasks?.filter(t => unread(t, read)).length ?? 0;
  const visible = tasks?.filter(t => filter === "全部" || (filter === "异常" ? failed(t) : labels[t.status] === filter));

  return (
    <>
      <button onClick={() => show(null)} aria-haspopup="dialog"
        aria-label={`任务中心，${count} 个进行中，${newCount} 个未读`}
        className="relative flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-hairline bg-paper-card px-3 py-1.5 text-xs font-medium shadow-sm transition hover:border-hairline-strong">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 6 2 2 3-4M12 6h9M3 13l2 2 3-4m4 2h9M3 20h18" />
        </svg>
        <span>任务<span className="hidden sm:inline">中心</span></span>
        {count > 0 && <span className="rounded-full bg-verdigris px-1.5 font-mono text-[11px] text-paper">{count}</span>}
        {newCount > 0 && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-paper bg-vermilion" />}
      </button>
      <dialog ref={dialog} aria-label="任务中心" onClose={() => { setSelected(null); setOpen(false); setNotice(null); }}
        onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
        className="m-0 ml-auto h-dvh max-h-none w-full max-w-[460px] bg-paper text-ink shadow-2xl backdrop:bg-obsidian/45 backdrop:backdrop-blur-sm">
        <div className="flex h-full flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-hairline bg-paper-card px-5 py-4">
            <div>
              <span className="editorial-label text-vermilion">Task Center</span>
              <h2 className="font-serif text-2xl font-semibold">
                {selected ? <button onClick={() => setSelected(null)} className="hover:text-vermilion">← 任务中心</button> : "任务中心"}
              </h2>
            </div>
            <button onClick={() => dialog.current?.close()} aria-label="关闭任务中心" className="size-9 rounded-full text-xl text-ink-muted hover:bg-paper-warm">×</button>
          </div>
          {offline && <p className="bg-ochre-soft p-3 text-center text-xs">任务列表连接中断，正在重连…</p>}
          {!open ? null : selected ? (
            <TaskView key={selected} id={selected} close={() => dialog.current?.close()}
              onRetry={t => setSelected(t.id)} />
          ) : (
            <>
              <div className="flex justify-between gap-0.5 px-2 py-4 sm:px-4">
                {filters.map(f => (
                  <button key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
                    className={cn("rounded-full whitespace-nowrap px-1.5 min-[360px]:px-2 sm:px-2.5 py-1.5 text-xs sm:text-[13px]", filter === f ? "bg-ink text-paper" : "text-ink-muted hover:bg-paper-warm")}>
                    {f}
                  </button>
                ))}
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pb-6">
                {visible?.map(t => (
                  <button key={t.id} onClick={() => setSelected(t.id)}
                    className="editorial-card-interactive block w-full p-4 text-left">
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <Status task={t} />
                      <span className="min-w-0 truncate">/{t.skillId}{t.researchLevel && " · " + researchLevelNames[t.researchLevel]} · {(t.provider || t.engine).toUpperCase()}</span>
                      <span className="ml-auto shrink-0">{active(t) ? <Elapsed task={t} /> : relativeTime(t.createdAt)}</span>
                      {unread(t, read) && <span className="size-2 rounded-full bg-vermilion" aria-label="未读" />}
                    </div>
                    <h3 className="my-2 line-clamp-2 break-words text-[15px] font-semibold">{t.topic}</h3>
                    <p className="truncate text-xs text-ink-muted">{t.error || t.message}</p>
                  </button>
                ))}
                {!visible?.length && (
                  <div className="mt-10 text-center text-sm text-ink-muted">
                    {!tasks ? "正在获取任务…" : tasks.length ? "没有符合条件的任务" : "暂无任务，提交快速生成后可在这里查看进度。"}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </dialog>
      {notice && !open && createPortal(
        <div role="status" className="fixed bottom-5 right-4 z-[80] flex w-[min(360px,calc(100vw-2rem))] animate-reveal-up items-center gap-3 rounded-2xl bg-ink p-4 text-sm text-paper shadow-obsidian-float">
          <div className="min-w-0 flex-1">
            <strong>{active(notice) ? "已加入后台任务" : failed(notice) ? "任务执行异常" : "任务已完成"}</strong>
            <p className="mt-1 truncate text-xs text-paper-deep">{notice.topic}</p>
          </div>
          <button className="rounded-full bg-paper-card px-3 py-1.5 text-xs text-ink" onClick={() => show(notice.id)}>
            {active(notice) ? "查看进度" : failed(notice) ? "查看详情" : "查看结果"}
          </button>
          <button aria-label="关闭通知" onClick={() => setNotice(null)}>×</button>
        </div>, document.body
      )}
    </>
  );
});

function draftTarget(task: TaskDetail) {
  if (task.scenario === "poster") return { id: "poster", file: "poster.html", nameCn: "商业海报" };
  if (task.scenario === "copy" && !task.platform) return { id: "copy", file: "copy.md", nameCn: "文案" };
  const skill = task.scenario === "copy" ? "mc-content" : task.skillId;
  // The brief is created separately. General planning tasks belong in strategy.
  const step = WORKFLOW_STEPS.find(s => s.skill === skill && s.id !== "brief")
    ?? WORKFLOW_STEPS.find(s => s.id === "strategy")!;
  return step.id === "content" ? { ...step, file: `content/${task.platform || "draft"}.md` } : step;
}

export async function saveCampaign(task: TaskDetail, version?: number) {
  const headers = { "Content-Type": "application/json" };
  const { id, file } = draftTarget(task);
  // A stable task UUID allows recovery even after the drawer closes or the page reloads.
  const slug = "quick-" + task.id + (version === undefined ? "" : "-v" + (version + 1));
  const url = `/api/campaigns/${slug}`;
  const href = `/campaigns/${slug}?step=${id}`;
  const existing = await fetch(url, { cache: "no-store" });
  if (existing.ok) {
    const campaign: CampaignDetail = await existing.json();
    if (campaign.files.some(f => f.path === file || f.path === ".drafts/" + file)) return href;
  } else if (existing.status === 404) {
    const platform = task.scenario === "copy" ? task.platform : undefined;
    const created = await fetch("/api/campaigns", {
      method: "POST", headers,
      body: JSON.stringify({
        slug, title: campaignTitle(task.topic) + (version === undefined ? "" : " · 方案 " + "ABC"[version]), goal: task.prompt,
        researchLevel: task.researchLevel,
        platforms: platform ? [platform] : task.scenario === "poster" ? ["海报素材"] : [],
      }),
    });
    const result = await created.json();
    if (!created.ok || result.slug !== slug) throw new Error(result.error || "创建项目失败");
  } else {
    throw new Error("暂时无法读取项目，请稍后重试。");
  }

  const saved = await fetch(url, {
    method: "PUT", headers,
    body: JSON.stringify({ file, content: task.output, draft: true, mode: task.mode,
      researchLevel: file === "research.md" ? task.researchLevel : undefined }),
  }).catch(() => null);
  if (!saved?.ok) throw new Error("项目已创建，草稿保存未确认。请重试，会继续保存到同一项目。");
  return href;
}

const tabs = ["实时输出", "执行日志", "原始需求"] as const;

function TaskView({ id, close, onRetry }: {
  id: string;
  close: () => void;
  onRetry: (task: TaskSummary) => void;
}) {
  const router = useRouter();
  const [task, setTask] = useState<TaskDetail>();
  const [tab, setTab] = useState<typeof tabs[number]>("实时输出");
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const path = `/api/tasks/${encodeURIComponent(id)}`;

  useEffect(() => {
    const stream = new EventSource(path + "/stream");
    stream.onmessage = event => {
      const detail: TaskDetail = JSON.parse(event.data);
      setTask(detail);
      setOffline(false);
      if (!active(detail)) stream.close();
    };
    stream.onerror = () => setOffline(true);
    return () => stream.close();
  }, [path]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const [choice, setChoice] = useState(0);
  const [rewriting, setRewriting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const copies = task?.status === "succeeded" && task.copyVariants ? parseCopies(task.output) : [];
  const selected = copies[choice];
  const output = selected?.text ?? task?.output ?? "";

  async function act(action: "rewrite" | "cancel" | "retry" | "save" | "copy") {
    if (!task || busy) return;
    setBusy(true);
    setError("");
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(output);
        setCopied(true);
      } else if (action === "save") {
        setSaving(true);
        const href = await saveCampaign({ ...task, output }, selected ? choice : undefined);
        close();
        router.push(href);
      } else if (action === "rewrite") {
        const res = await fetch("/api/tasks", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scenario: task.scenario, platform: task.platform, skillId: task.skillId,
            prompt: task.prompt, topic: "重写 · " + task.topic.replace(/^重写 · /, ""),
            copyVariants: true, rewrite: { original: output, feedback: feedback.trim() },
          }),
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || "重写提交失败");
        onRetry(result);
      } else {
        const response = await fetch(path + "/" + action, { method: "POST" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "操作失败");
        if (action === "retry") onRetry(result);
        else setTask(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败");
    } finally {
      setSaving(false);
      setBusy(false);
    }
  }

  if (!task) return <p className="p-6 text-sm text-ink-muted">{offline ? "暂时无法获取任务详情，请返回任务列表重试。" : "加载详情中…"}</p>;
  const target = task.status === "succeeded" && task.output.trim() ? draftTarget(task) : null;
  const richText = task.scenario !== "poster" && !active(task);

  return (
    <>
      <div className="space-y-3 px-5 pt-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <Status task={task} />
          {scenarios[task.scenario]} · /{task.skillId} · {(task.provider || task.engine).toUpperCase()}
          {task.researchLevel && <span>研究档位 · {researchLevelNames[task.researchLevel]}</span>}
          <Elapsed task={task} />
        </div>
        <h3 className="line-clamp-2 break-words font-serif text-xl font-semibold">{task.topic}</h3>
        <p className={cn("max-h-24 overflow-auto whitespace-pre-wrap break-words text-[13px]", task.error ? "text-vermilion-deep" : "text-ink-muted")}>
          {offline ? "详情连接中断，正在重连…" : task.error || task.message}
        </p>
        <div className="flex gap-5">
          {tabs.map(t => (
            <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t}
              className={cn("border-b-2 py-2 text-sm", tab === t ? "border-vermilion font-semibold text-ink" : "border-transparent text-ink-muted")}>
              {t === "实时输出" && task.status === "succeeded" ? "生成结果" : t}
            </button>
          ))}
        </div>
      </div>
      {selected && tab === "实时输出" && <div className="flex flex-wrap gap-2 px-5 py-3">
        {copies.map((copy, i) => <button key={copy.label} disabled={busy} aria-pressed={choice === i}
          onClick={() => {setChoice(i); setCopied(false); setRewriting(false); setFeedback(""); setError("");}}
          className={cn("rounded-full border px-3 py-2 text-xs", choice === i ? "bg-ink text-paper" : "border-hairline hover:border-ink")}>
          {copy.label}
        </button>)}
      </div>}
      <div key={tab + choice} className="flex-1 overflow-auto overscroll-contain border-y border-hairline bg-paper-card p-5 text-sm leading-7 [overflow-wrap:anywhere]">
        {tab === "实时输出" && (
          task.output ? richText ? (
            <div className="prose-editorial">
              <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{output}</ReactMarkdown>
            </div>
          ) : <pre className="whitespace-pre-wrap">{task.output}</pre>
          : <p className="text-ink-muted">{active(task) ? "等待引擎输出，可关闭面板继续工作。" : "暂无输出"}</p>
        )}
        {tab === "执行日志" && <pre className="whitespace-pre-wrap text-xs leading-6">{[
          new Date(task.createdAt).toLocaleString("zh-CN") + "  已加入队列",
          ...(task.startedAt ? [new Date(task.startedAt).toLocaleString("zh-CN") + "  开始执行"] : []),
          ...task.logs,
          ...(task.finishedAt ? [new Date(task.finishedAt).toLocaleString("zh-CN") + "  " + task.message] : []),
        ].join("\n")}</pre>}
        {tab === "原始需求" && <p className="whitespace-pre-wrap">{task.prompt}{task.rewrite && "\n修改要求：" + (task.rewrite.feedback || "换个方向重写") + "\n参考原稿：" + task.rewrite.original}</p>}
      </div>
      <div className="p-4">
        {rewriting && <div className="mb-3 space-y-2">
          <label htmlFor="rewrite-note" className="text-sm">想怎么改？原稿会保留在任务列表里。</label>
          <textarea id="rewrite-note" rows={2} maxLength={500} disabled={busy} value={feedback}
            onChange={e=>setFeedback(e.target.value)} placeholder="选填，例如短一点，像店主在朋友圈聊天，保留价格。"
            className="w-full rounded-xl border border-hairline bg-paper p-3 text-sm" />
          <div className="flex justify-end gap-2">
            <button disabled={busy} className="btn-ghost" onClick={()=>setRewriting(false)}>取消</button>
            <button disabled={busy} className="btn-vermilion" onClick={()=>act("rewrite")}>重写 3 版 →</button>
          </div>
        </div>}
        {target && selected && !rewriting && <p className="mb-3 text-sm text-ink-muted">当前为「{selected.label}」，只保存这一版。不同版本分别建项目。</p>}
        {target && !selected && !rewriting && <p className="mb-3 text-sm text-ink-muted">
          结果将保存为「{target.nameCn}」草稿，可在项目中继续编辑。再次打开会保留你的修改。
        </p>}
        {error && <p role="alert" className="mb-2 text-sm text-vermilion-deep">{error}</p>}
        <fieldset disabled={busy} className={rewriting ? "hidden" : "flex flex-wrap justify-end gap-2 disabled:opacity-60"}>
          {target && (selected || task.scenario === "copy" || task.skillId === "mc-copy") &&
            <button className="btn-ghost" onClick={()=>{setTab("实时输出");setRewriting(true);}}>重写这一版</button>}
          {active(task) && <button className="btn-ghost" onClick={close}>后台继续运行</button>}
          {selected ? null : active(task) ? (
            <button className="btn-ghost text-vermilion-deep" onClick={() => act("cancel")}>
              {task.status === "queued" ? "取消排队" : "停止任务"}
            </button>
          ) : (
            <button className="btn-ghost" onClick={() => act("retry")}>{task.status === "succeeded" ? "重新运行" : "重试"}</button>
          )}
          {task.output.trim() && (
            <button className="btn-ghost" onClick={() => act("copy")}>{copied ? "已复制" : selected ? "复制这一版" : "复制结果"}</button>
          )}
          {target && (
            <button className="btn-vermilion" onClick={() => act("save")}>{saving ? "保存中…" : selected ? "保存这一版" : "保存并打开项目"}</button>
          )}
        </fieldset>
      </div>
    </>
  );
}
