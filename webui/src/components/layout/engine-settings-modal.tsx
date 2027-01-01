"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  ApiProtocol,
  CliProvider,
  DetectedCli,
  EngineMode,
  EngineSettings,
} from "@/lib/settings";

interface EngineSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (settings: EngineSettings) => void;
}

const API_PRESETS: Array<{
  label: string;
  protocol: ApiProtocol;
  baseUrl: string;
}> = [
  { label: "OpenAI", protocol: "openai", baseUrl: "https://api.openai.com/v1" },
  { label: "DeepSeek", protocol: "openai", baseUrl: "https://api.deepseek.com/v1" },
  { label: "OpenRouter", protocol: "openai", baseUrl: "https://openrouter.ai/api/v1" },
  { label: "Anthropic", protocol: "anthropic", baseUrl: "https://api.anthropic.com/v1" },
  { label: "Gemini", protocol: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta" },
  { label: "本地 Ollama", protocol: "openai", baseUrl: "http://127.0.0.1:11434/v1" },
];

export function EngineSettingsModal({
  open,
  onClose,
  onSaved,
}: EngineSettingsModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [detectedClis, setDetectedClis] = useState<DetectedCli[]>([]);

  const [mode, setMode] = useState<EngineMode>("cli");
  const [cliProvider, setCliProvider] = useState<CliProvider>("gemini");
  const [cliModel, setCliModel] = useState("");
  const [apiProtocol, setApiProtocol] = useState<ApiProtocol>("openai");
  const [apiBaseUrl, setApiBaseUrl] = useState("https://api.openai.com/v1");
  const [apiModel, setApiModel] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKeyMasked, setApiKeyMasked] = useState("");
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setFeedback(null);
    setApiKeyInput("");
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data: { settings?: EngineSettings; detectedClis?: DetectedCli[] }) => {
        if (data.detectedClis) setDetectedClis(data.detectedClis);
        if (data.settings) {
          setMode(data.settings.mode);
          setCliProvider(data.settings.cliProvider);
          setCliModel(data.settings.cliModel || "");
          setApiProtocol(data.settings.apiProtocol);
          setApiBaseUrl(data.settings.apiBaseUrl);
          setApiModel(data.settings.apiModel || "");
          setApiKeyMasked(data.settings.apiKeyMasked || "");
          setApiKeyConfigured(data.settings.apiKeyConfigured);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async (): Promise<EngineSettings | null> => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          cliProvider,
          cliModel,
          apiProtocol,
          apiBaseUrl,
          apiModel,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || "保存失败" });
        return null;
      }
      if (data.settings) {
        setApiKeyMasked(data.settings.apiKeyMasked || "");
        setApiKeyConfigured(data.settings.apiKeyConfigured);
        setApiKeyInput("");
        onSaved?.(data.settings);
      }
      setFeedback({ ok: true, text: "已保存到本地 webui/.env.local（不会提交到 Git）" });
      return data.settings as EngineSettings;
    } catch {
      setFeedback({ ok: false, text: "网络异常，保存失败" });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const saved = await handleSave();
    if (!saved) return;
    setTesting(true);
    try {
      const res = await fetch("/api/settings", { method: "PUT" });
      const data = (await res.json()) as { ok: boolean; message: string };
      setFeedback({ ok: data.ok, text: data.message });
    } catch {
      setFeedback({ ok: false, text: "连接测试失败" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/50 px-4 backdrop-blur-[3px] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-hairline bg-paper-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div>
            <span className="editorial-label text-vermilion">AGENT ENGINE</span>
            <h2 className="mt-0.5 font-serif text-[22px] font-semibold text-ink">
              AI 执行引擎设置
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted hover:border-hairline-strong hover:text-ink"
            aria-label="关闭引擎设置"
          >
            ✕
          </button>
        </div>

        {/* Segmented Control */}
        <div className="px-6 pt-5">
          <div className="grid grid-cols-2 rounded-2xl bg-paper-warm p-1">
            <button
              type="button"
              onClick={() => setMode("cli")}
              className={cn(
                "rounded-xl py-2.5 text-[13px] font-medium transition-all",
                mode === "cli"
                  ? "bg-paper-card text-ink shadow-sm"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              本机 CLI 模式（-p / exec）
            </button>
            <button
              type="button"
              onClick={() => setMode("api")}
              className={cn(
                "rounded-xl py-2.5 text-[13px] font-medium transition-all",
                mode === "api"
                  ? "bg-paper-card text-ink shadow-sm"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              自定义 API 模式（自配 Key）
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 px-6 py-5">
          {loading ? (
            <div className="py-10 text-center font-mono text-[12px] text-ink-muted">
              正在检测本机 CLI 与配置...
            </div>
          ) : mode === "cli" ? (
            <>
              <p className="text-[12.5px] leading-relaxed text-ink-muted">
                直接复用你本机已登录的终端 Agent，无需重复填 Key；后端通过非交互模式（<code className="font-mono text-ink">-p</code> / <code className="font-mono text-ink">exec</code>）流式驱动执行。
              </p>

              <div className="space-y-2">
                {detectedClis.map((cli) => {
                  const selected = cliProvider === cli.id;
                  return (
                    <button
                      key={cli.id}
                      type="button"
                      onClick={() => setCliProvider(cli.id)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all",
                        selected
                          ? "border-ink bg-paper shadow-sm"
                          : "border-hairline bg-paper-card hover:border-hairline-strong"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "flex h-4 w-4 items-center justify-center rounded-full border",
                            selected ? "border-ink bg-ink" : "border-hairline-strong"
                          )}
                        >
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-paper-card" />}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[13.5px] font-semibold text-ink">
                              {cli.label}
                            </span>
                            <code className="rounded bg-paper-warm px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted">
                              {cli.modeHint}
                            </code>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-ink-faint">
                            {cli.available ? cli.path : `未在 PATH 中检测到 ${cli.command}`}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-medium",
                          cli.available
                            ? "bg-verdigris-soft text-verdigris"
                            : "bg-paper-warm text-ink-faint"
                        )}
                      >
                        {cli.available ? "已就绪" : "未安装"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="editorial-label block">指定模型参数（选填，留空使用 CLI 默认）</label>
                <input
                  type="text"
                  value={cliModel}
                  onChange={(e) => setCliModel(e.target.value)}
                  placeholder="留空即自动使用本机 CLI 当前默认模型"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[12.5px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="editorial-label block">一键填入服务商地址</label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {API_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setApiProtocol(preset.protocol);
                        setApiBaseUrl(preset.baseUrl);
                      }}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[11.5px] transition",
                        apiBaseUrl === preset.baseUrl
                          ? "border-ink bg-ink text-paper-card"
                          : "border-hairline bg-paper text-ink-muted hover:border-hairline-strong hover:text-ink"
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="editorial-label block">协议格式</label>
                  <select
                    value={apiProtocol}
                    onChange={(e) => setApiProtocol(e.target.value as ApiProtocol)}
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3 py-2.5 text-[12.5px] text-ink focus:border-ink focus:outline-none"
                  >
                    <option value="openai">OpenAI 兼容</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="gemini">Gemini</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="editorial-label block">Model ID</label>
                  <input
                    type="text"
                    value={apiModel}
                    onChange={(e) => setApiModel(e.target.value)}
                    placeholder="填写你在服务商处可用的模型名称"
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[12.5px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="editorial-label block">API Base URL</label>
                <input
                  type="text"
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[12.5px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-ink-muted">API 模式不自动发送品牌记忆。指令、当前文档、简报和部分摘要可能发送给所选服务商，请先脱敏。</p>
                  <label className="editorial-label">API Key</label>
                  {apiKeyConfigured && (
                    <span className="font-mono text-[10.5px] text-verdigris">
                      已配置 ({apiKeyMasked})
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    apiKeyConfigured
                      ? "留空保持现有 Key，或输入新 Key 覆盖"
                      : "sk-..."
                  }
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-paper px-3.5 py-2.5 font-mono text-[12.5px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-ink-faint">
                  密钥仅写入本机被 Git 忽略的 <code className="font-mono">webui/.env.local</code>，绝不上传或提交。
                </p>
              </div>
            </>
          )}

          {feedback && (
            <div
              className={cn(
                "rounded-xl border px-3.5 py-2.5 text-[12.5px]",
                feedback.ok
                  ? "border-verdigris/30 bg-verdigris-soft text-verdigris"
                  : "border-vermilion/30 bg-vermilion-soft text-vermilion"
              )}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-hairline bg-paper/60 px-6 py-3.5">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || saving}
            className="btn-ghost"
          >
            {testing ? "测试中..." : "测试连接"}
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-ghost">
              关闭
            </button>
            <button
              type="button"
              onClick={async () => {
                const ok = await handleSave();
                if (ok) setTimeout(onClose, 500);
              }}
              disabled={saving}
              className="btn-vermilion"
            >
              {saving ? "保存中..." : "保存并启用"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
