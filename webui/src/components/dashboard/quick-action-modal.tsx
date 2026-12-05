"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { useWorkspaceUI } from "@/components/layout/app-shell";

export type QuickScenario = "copy" | "poster" | "custom";

interface QuickActionModalProps {
  open: boolean;
  scenario: QuickScenario;
  initialPrompt?: string;
  onClose: () => void;
}

const PLATFORMS = ["小红书图文", "微信公众号", "抖音短视频口播", "朋友圈文案"];
const GOALS = ["种草引流", "新品首发", "促销转化", "品牌故事"];
const POSTER_RATIOS = ["小红书 3:4", "手机海报 9:16", "公众号首图 16:9"];
const POSTER_STYLES = ["编辑部极简风", "高对比商业大促", "温暖杂志质感"];

export function QuickActionModal({
  open,
  scenario,
  initialPrompt = "",
  onClose,
}: QuickActionModalProps) {
  const router = useRouter();
  const { engineLabel, openEngineSettings } = useWorkspaceUI();

  const [platform, setPlatform] = useState(PLATFORMS[0]);
  const [goal, setGoal] = useState(GOALS[0]);
  const [ratio, setRatio] = useState(POSTER_RATIOS[0]);
  const [style, setStyle] = useState(POSTER_STYLES[0]);
  const [topic, setTopic] = useState(initialPrompt);

  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setTopic(initialPrompt);
      setOutput("");
      setError(null);
      setStatusText("");
    }
  }, [open, initialPrompt, scenario]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !running) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, running, onClose]);

  if (!open) return null;

  const buildPrompt = () => {
    if (scenario === "copy") {
      return `请为我创作一篇【${platform}】营销文案，核心目标是【${goal}】。产品/主题说明：${topic}。请给出 3 个吸睛标题备选、完整正文、互动引导和标签，并严格遵守广告法合规要求。`;
    }
    if (scenario === "poster") {
      return `请直接输出一个完整的单文件 HTML 商业海报（包含内联 CSS，尺寸适配 ${ratio}，视觉风格为「${style}」）。海报主题与卖点：${topic}。不要输出多余解释，保证文字高对比度清晰可读。`;
    }
    return topic;
  };

  const handleRun = async () => {
    const finalPrompt = buildPrompt().trim();
    if (!finalPrompt) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setOutput("");
    setError(null);
    setStatusText("正在启动执行引擎...");

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: finalPrompt,
          skillId: scenario === "poster" ? "poster" : scenario === "copy" ? "content" : undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const text = await res.text();
        throw new Error(text || `请求失败 (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith("data:")) continue;
          try {
            const payload = JSON.parse(line.slice(5).trim()) as {
              type: string;
              text?: string;
              message?: string;
            };
            if (payload.type === "status" && payload.message) {
              setStatusText(payload.message);
            } else if (payload.type === "chunk" && payload.text) {
              setOutput((prev) => prev + payload.text);
            } else if (payload.type === "error" && payload.message) {
              setError(payload.message);
            } else if (payload.type === "done") {
              setStatusText("生成完成");
            }
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "执行失败");
      }
    } finally {
      setRunning(false);
    }
  };

  const handleSaveAsCampaign = async () => {
    if (!output.trim()) return;
    setSavingCampaign(true);
    try {
      const name = topic.trim().slice(0, 32) || "快速生成任务";
      const createRes = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          goal: buildPrompt(),
          platforms: scenario === "copy" ? platform : "海报素材",
        }),
      });
      const created = (await createRes.json()) as { slug?: string };
      if (!createRes.ok || !created.slug) return;

      const fileName =
        scenario === "poster"
          ? "posters.html"
          : scenario === "copy"
            ? `content/${platform}.md`
            : "copy.md";

      await fetch(`/api/campaigns/${created.slug}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: fileName, content: output }),
      });

      onClose();
      router.push(`/campaigns/${created.slug}`);
    } finally {
      setSavingCampaign(false);
    }
  };

  const titleMap: Record<QuickScenario, string> = {
    copy: "写爆款内容",
    poster: "做商业海报",
    custom: "直接运行营销 Agent",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/55 px-4 py-6 backdrop-blur-[3px] animate-fade-in"
      onClick={() => !running && onClose()}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-hairline bg-paper-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="editorial-label text-vermilion">QUICK ACTION</span>
              <button
                type="button"
                onClick={openEngineSettings}
                className="rounded-full border border-hairline bg-paper px-2.5 py-0.5 font-mono text-[10.5px] text-ink-muted hover:border-ink hover:text-ink"
              >
                引擎：{engineLabel}
              </button>
            </div>
            <h2 className="mt-1 font-serif text-[22px] font-semibold text-ink">
              {titleMap[scenario]}
            </h2>
          </div>
          <button
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted hover:text-ink"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5 space-y-4">
          {scenario === "copy" && (
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <p className="editorial-label mb-2">发布平台</p>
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
                <p className="editorial-label mb-2">营销目标</p>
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
                <p className="editorial-label mb-2">画幅尺寸</p>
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
                <p className="editorial-label mb-2">视觉风格</p>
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
            <p className="editorial-label mb-1.5">
              {scenario === "custom" ? "告诉 Agent 你想完成什么" : "产品卖点 / 活动主题（一句话即可）"}
            </p>
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="例如：夏季防晒喷雾，主打不泛白不搓泥，面向 25-35 岁通勤女性，首发价 129 元..."
              className="w-full rounded-2xl border border-hairline bg-paper p-3.5 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="font-mono text-[11.5px] text-ink-muted">
              {statusText || "已自动挂载品牌大脑（memory/brand-memory.md）"}
            </span>
            <div className="flex items-center gap-2">
              {running ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="btn-ghost text-vermilion"
                >
                  停止生成
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRun}
                  disabled={!topic.trim()}
                  className="btn-vermilion"
                >
                  立即生成
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-2xl border border-vermilion/30 bg-vermilion-soft px-4 py-3 text-[12.5px] text-vermilion">
              <p>{error}</p>
              <button
                type="button"
                onClick={openEngineSettings}
                className="mt-2 rounded-full bg-vermilion px-3 py-1 text-[11.5px] font-medium text-white"
              >
                去检查执行引擎设置
              </button>
            </div>
          )}

          {(output || running) && (
            <div className="rounded-2xl border border-hairline bg-paper p-5">
              <div className="mb-3 flex items-center justify-between border-b border-hairline pb-2.5">
                <span className="editorial-label text-verdigris">
                  {running ? "正在实时流式输出..." : "生成结果"}
                </span>
                {output && !running && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(output);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1800);
                      }}
                      className="btn-ghost py-1 text-[11.5px]"
                    >
                      {copied ? "✓ 已复制" : "复制全文"}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveAsCampaign}
                      disabled={savingCampaign}
                      className="btn-vermilion py-1 text-[11.5px]"
                    >
                      {savingCampaign ? "保存中..." : "存入战役继续精修 →"}
                    </button>
                  </div>
                )}
              </div>
              <article className="prose-editorial max-h-[340px] overflow-y-auto scrollbar-thin">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {output || "思考中..."}
                </ReactMarkdown>
              </article>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
