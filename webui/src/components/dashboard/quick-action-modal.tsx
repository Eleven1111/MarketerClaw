"use client";

import { useEffect, useState } from "react";
import { sources, withMaterial } from "./materials";
import { ReportUpload } from "../report-upload";
import { useSubmitTask } from "./use-submit-task";
import { cn } from "@/lib/utils";
import { useWorkspaceUI } from "@/components/layout/app-shell";

import { goalGuides, goalPrompt, type GoalId } from "./goal-guides";

export type QuickScenario = "copy" | "poster" | GoalId;

interface QuickActionModalProps {
  initial?: string;
  scenario: QuickScenario;
  onClose: () => void;
}

const PLATFORMS = ["小红书图文", "微信公众号", "抖音短视频口播", "朋友圈文案"];
const GOALS = ["吸引顾客进店", "新品首发", "促销转化", "品牌故事"];
const POSTER_RATIOS = ["小红书 3:4", "手机海报 9:16", "公众号首图 16:9"];
const POSTER_STYLES = ["简洁留白", "醒目促销", "温暖杂志质感"];

export function QuickActionModal({
  scenario,
  initial = "",
  onClose,
}: QuickActionModalProps) {
  const { submit, submitting, error } = useSubmitTask();
  const { engineLabel, openEngineSettings } = useWorkspaceUI();

  const guide = scenario === "copy" || scenario === "poster" ? null : goalGuides[scenario];
  const title = guide?.title ?? (scenario === "copy" ? "写一条种草文案" : "做一张活动海报");
  const details = guide ?? (scenario === "copy" ? {
    field: "卖给谁、好在哪、希望顾客看完做什么？",
    example: "给上班族推荐 39 元的保温饭袋，能装两个饭盒，内衬一擦就干净。希望大家进店选颜色。",
    outcome: "每版都有标题、完整正文、结尾互动和推荐标签。",
  } : {
    field: "活动叫什么、何时何地办、有什么优惠、如何参加？",
    example: "周六下午 2 点，青禾咖啡南门店新品试饮。前 20 位免费，到店报活动名参加。",
    outcome: "生成一张网页海报。完成后在任务中心保存到项目，就能打开预览。交付的是 HTML 网页文件。",
  });

  const [platform, setPlatform] = useState(PLATFORMS.find(name=>initial.includes(name)) ?? PLATFORMS[0]);
  const [goal, setGoal] = useState(GOALS[0]);
  const [ratio, setRatio] = useState(POSTER_RATIOS[0]);
  const [style, setStyle] = useState(POSTER_STYLES[0]);
  const [topic, setTopic] = useState(initial);
  const source = sources[scenario];
  const copyVariants = ["copy", "livestream", "distribution", "welcome", "engage", "reorder", "winback", "positioning"].includes(scenario);
  const [material, setMaterial] = useState("");
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState("");
  const locked = submitting || reading;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submitting, onClose]);

  const buildPrompt = () => {
    if (scenario !== "copy" && scenario !== "poster") return goalPrompt(scenario, topic);
    if (scenario === "copy") {
      return `请为我创作一篇【${platform}】营销文案，核心目标是【${goal}】。产品/主题说明：${topic}。请写成种草文案，不虚构使用经历。请给出一个贴合正文的标题、完整正文、互动引导和标签，并严格遵守广告法合规要求。`;
    }
    return `请直接输出一个完整的单文件 HTML 商业海报（包含内联 CSS，尺寸适配 ${ratio}，视觉风格为「${style}」）。海报主题与卖点：${topic}。不得虚构活动时间、价格或地址。不要输出多余解释，保证文字高对比度清晰可读。`;
  };

  const handleRun = async () => {
    if (locked) return;
    const prompt = withMaterial(buildPrompt(), source, material);
    if (prompt.length > 32000) {
      setFileError("资料和要求合起来太长，请删去无关内容后再试。");
      return;
    }
    if (await submit({
      prompt, copyVariants,
      topic: topic.trim() || title,
      scenario: scenario === "copy" || scenario === "poster" ? scenario : "custom",
      platform: scenario === "copy" ? platform : undefined,
      skillId: guide?.step ?? (scenario === "copy" ? "content" : "poster"),
    })) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/55 px-4 py-6 backdrop-blur-[3px] animate-fade-in"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-hairline bg-paper-card shadow-2xl"
        role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="editorial-label text-vermilion">AI 起草</span>
              <button
                type="button"
                onClick={openEngineSettings}
                className="rounded-full border border-hairline bg-paper px-2.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:border-ink hover:text-ink"
              >
                AI 设置 · {engineLabel}
              </button>
            </div>
            <h2 className="mt-1 font-serif text-[22px] font-semibold text-ink">
              {title}
            </h2>
          </div>
          <button
            aria-label="关闭" disabled={submitting}
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5 space-y-4">
          <p className="text-sm leading-6 text-ink-soft">{details.outcome}</p>
          {copyVariants && <p className="text-sm text-verdigris">一次写 3 版，从场景、好处和顾客提问切入。选中喜欢的版本还能继续重写。</p>}
          {scenario === "copy" && (
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <p className="editorial-label mb-2">准备发到哪里？</p>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORMS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPlatform(p)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[12px] transition",
                        platform === p
                          ? "border-ink bg-ink text-paper-card"
                          : "border-hairline bg-paper text-ink-muted hover:text-ink"
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="editorial-label mb-2">这次最想做什么？</p>
                <div className="flex flex-wrap gap-1.5">
                  {GOALS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGoal(g)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[12px] transition",
                        goal === g
                          ? "border-ink bg-ink text-paper-card"
                          : "border-hairline bg-paper text-ink-muted hover:text-ink"
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {scenario === "poster" && (
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <p className="editorial-label mb-2">海报用在哪里？</p>
                <div className="flex flex-wrap gap-1.5">
                  {POSTER_RATIOS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRatio(r)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[12px] transition",
                        ratio === r
                          ? "border-ink bg-ink text-paper-card"
                          : "border-hairline bg-paper text-ink-muted hover:text-ink"
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="editorial-label mb-2">喜欢哪种风格？</p>
                <div className="flex flex-wrap gap-1.5">
                  {POSTER_STYLES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStyle(s)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[12px] transition",
                        style === s
                          ? "border-ink bg-ink text-paper-card"
                          : "border-hairline bg-paper text-ink-muted hover:text-ink"
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label htmlFor="quick-topic" className="text-sm font-medium">
                {details.field}
              </label>
              {!topic.trim() && !material && !reading && <button type="button" className="shrink-0 text-sm text-vermilion-deep hover:underline"
                onClick={()=>setTopic(details.example)}>填入示例</button>}
            </div>
            <textarea id="quick-topic"
              rows={4}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={material ? "还有什么要求？例如想重点看什么、发到哪个平台。" : "例如，"+details.example}
              className="w-full rounded-2xl border border-hairline bg-paper p-3.5 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
            />
          </div>

          {source && <div className="space-y-2">
            <ReportUpload material={(material ? "继续添加" : "上传") + source[0]} disabled={locked}
              onBusy={setReading} onError={setFileError} limit={30000}
              onImport={text => setMaterial(previous => previous ? previous + "\n\n" + text : text)} />
            <p className="text-xs leading-5 text-ink-muted">可拖入文件，只读取文字。提交前请核对内容、删去个人信息，资料会随任务发给 AI。</p>
            {material && <>
              <div className="flex justify-between text-xs">
                <label htmlFor="source-text">已读入 {material.length} 字，可修改{scenario === "competitors" ? "，请标明每家店名" : ""}</label>
                <button type="button" disabled={locked} className="underline" onClick={()=>{setMaterial("");setFileError("");}}>清空资料</button>
              </div>
              <textarea id="source-text" rows={5} disabled={locked} value={material}
                onChange={e=>{setMaterial(e.target.value);setFileError("");}}
                className="w-full rounded-xl border border-hairline bg-paper p-3 text-sm leading-6" />
            </>}
            {fileError && <p role="alert" className="text-sm text-vermilion-deep">{fileError}</p>}
          </div>}
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-ink-muted">
              完成后在「任务」里查看和保存
            </span>
            <button
              type="button"
              onClick={handleRun}
              disabled={locked || (!topic.trim() && !material.trim())}
              className="btn-vermilion shrink-0 disabled:opacity-40"
            >
              {submitting ? "提交中…" : copyVariants ? "生成 3 版 →" : "生成草稿 →"}
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-vermilion">{error}</p>}
        </div>
      </div>
    </div>
  );
}
