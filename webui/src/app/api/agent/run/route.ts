import { NextRequest } from "next/server";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { readRawEngineConfig, type CliProvider } from "@/lib/settings";
import { readBrandMemory } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

const REPO_ROOT = path.resolve(process.cwd(), "..");

interface RunRequestBody {
  prompt: string;
  campaignSlug?: string;
  skillId?: string;
  targetFile?: string;
  currentContent?: string;
  engineOverride?: "cli" | "api";
  cliOverride?: CliProvider;
}

function buildContextPrompt(body: RunRequestBody): { system: string; user: string } {
  const memory = readBrandMemory();
  const memorySnippet = memory.exists ? memory.content.slice(0, 2200) : "";

  let briefSnippet = "";
  if (body.campaignSlug) {
    const briefPath = path.join(REPO_ROOT, "campaigns", body.campaignSlug, "brief.md");
    if (fs.existsSync(briefPath)) {
      briefSnippet = fs.readFileSync(briefPath, "utf-8").slice(0, 1800);
    }
  }

  let skillSnippet = "";
  if (body.skillId) {
    const skillName = body.skillId.startsWith("mc-") ? body.skillId : `mc-${body.skillId}`;
    const skillPath = path.join(REPO_ROOT, "skills", skillName, "SKILL.md");
    if (fs.existsSync(skillPath)) {
      skillSnippet = fs.readFileSync(skillPath, "utf-8").slice(0, 2000);
    }
  }

  const systemParts = [
    "你是 MarketerClaw 资深市场营销专家 Agent。请直接输出高质量、可落地的中文营销交付物（Markdown 或 HTML，按要求输出），避免空话和 AI 套话，严格遵守广告法合规要求，严禁残留任何未替换的占位符。",
  ];
  if (memorySnippet) {
    systemParts.push(`\n## 品牌大脑（memory/brand-memory.md）\n${memorySnippet}`);
  }
  if (skillSnippet) {
    systemParts.push(`\n## 当前技能规范\n${skillSnippet}`);
  }

  const userParts: string[] = [];
  if (body.campaignSlug) {
    userParts.push(`当前战役目录：campaigns/${body.campaignSlug}`);
  }
  if (body.targetFile) {
    userParts.push(`当前关联文件：${body.targetFile}`);
  }
  if (briefSnippet) {
    userParts.push(`\n### 战役简报 (brief.md)\n${briefSnippet}`);
  }
  if (body.currentContent) {
    userParts.push(`\n### 当前文档内容\n${body.currentContent.slice(0, 4000)}`);
  }
  userParts.push(`\n### 用户指令\n${body.prompt}`);

  return {
    system: systemParts.join("\n"),
    user: userParts.join("\n"),
  };
}

function sendSse(controller: ReadableStreamDefaultController, payload: Record<string, unknown>) {
  const encoder = new TextEncoder();
  controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
}

async function runViaApi(
  controller: ReadableStreamDefaultController,
  system: string,
  user: string,
  signal: AbortSignal
) {
  const { settings, apiKey } = readRawEngineConfig();
  if (!apiKey) {
    throw new Error("未配置自定义 API Key。请点击顶部「执行引擎」配置 API Key，或切换为本地 CLI 模式。");
  }
  if (!settings.apiModel) {
    throw new Error("未配置模型名称（Model ID）。请点击顶部「执行引擎」填写模型名称。");
  }

  const base = settings.apiBaseUrl.replace(/\/+$/, "");
  sendSse(controller, {
    type: "status",
    message: `已连接 API 引擎 · ${settings.apiProtocol} (${settings.apiModel})`,
  });

  let fullText = "";

  if (settings.apiProtocol === "openai") {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: settings.apiModel,
        stream: true,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal,
    });

    if (!res.ok || !res.body) {
      const txt = await res.text();
      throw new Error(`API 请求失败 (${res.status}): ${txt.slice(0, 240)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const dataStr = trimmed.slice(5).trim();
        if (dataStr === "[DONE]") continue;
        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            sendSse(controller, { type: "chunk", text: delta });
          }
        } catch {
          // ignore partial JSON
        }
      }
    }
  } else if (settings.apiProtocol === "anthropic") {
    const res = await fetch(`${base}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: settings.apiModel,
        max_tokens: 4096,
        stream: true,
        system,
        messages: [{ role: "user", content: user }],
      }),
      signal,
    });

    if (!res.ok || !res.body) {
      const txt = await res.text();
      throw new Error(`Anthropic API 请求失败 (${res.status}): ${txt.slice(0, 240)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        try {
          const parsed = JSON.parse(trimmed.slice(5).trim()) as {
            type?: string;
            delta?: { text?: string };
          };
          if (parsed.type === "content_block_delta" && parsed.delta?.text) {
            fullText += parsed.delta.text;
            sendSse(controller, { type: "chunk", text: parsed.delta.text });
          }
        } catch {
          // ignore
        }
      }
    }
  } else {
    const url = `${base}/models/${encodeURIComponent(settings.apiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ parts: [{ text: user }] }],
      }),
      signal,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Gemini API 请求失败 (${res.status}): ${txt.slice(0, 240)}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    fullText = text;
    sendSse(controller, { type: "chunk", text });
  }

  sendSse(controller, { type: "done", outputText: fullText, engine: "api" });
}

async function runViaCli(
  controller: ReadableStreamDefaultController,
  provider: CliProvider,
  combinedPrompt: string,
  cliModel: string,
  signal: AbortSignal
) {
  const { detectedClis } = readRawEngineConfig();
  const target = detectedClis.find((c) => c.id === provider);
  if (!target?.available || !target.path) {
    throw new Error(
      `本机未找到 ${provider} CLI。请点击顶部「执行引擎」切换到已安装的本地 CLI 或自定义 API 模式。`
    );
  }

  let args: string[] = [];
  if (provider === "claude") {
    args = ["-p", combinedPrompt];
    if (cliModel) args.push("--model", cliModel);
  } else if (provider === "gemini") {
    args = ["-p", combinedPrompt];
    if (cliModel) args.push("-m", cliModel);
  } else {
    args = ["exec", combinedPrompt];
    if (cliModel) args.push("-m", cliModel);
  }

  sendSse(controller, {
    type: "status",
    message: `正在调用本机 ${target.label} (${target.modeHint})…`,
  });

  await new Promise<void>((resolve, reject) => {
    const child = spawn(target.path!, args, {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let fullText = "";
    let stderrText = "";

    const onAbort = () => {
      child.kill("SIGTERM");
    };
    signal.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf-8");
      fullText += text;
      sendSse(controller, { type: "chunk", text });
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf-8");
      stderrText += text;
      const clean = text.replace(/\x1b\[[0-9;]*m/g, "").trim();
      if (!clean) return;
      // Translate noisy CLI banner/protocol lines into marketer-friendly status updates
      if (/reading additional input|openai codex|^\d+\.\d+\.\d+|^-{3,}|^workdir:|^model:|^provider:|^approval:|^sandbox:|^reasoning|^session id:/i.test(clean)) {
        sendSse(controller, { type: "log", message: "正在读取品牌档案与战役上下文…" });
      } else if (/tokens used/i.test(clean)) {
        sendSse(controller, { type: "log", message: "已完成深度思考，正在整理成稿…" });
      } else if (/^thinking|^exec/i.test(clean)) {
        sendSse(controller, { type: "log", message: "Agent 正在推演营销方案…" });
      }
    });

    child.on("error", (err) => {
      signal.removeEventListener("abort", onAbort);
      reject(err);
    });

    child.on("close", (code) => {
      signal.removeEventListener("abort", onAbort);
      if (code !== 0 && !fullText.trim()) {
        reject(new Error(stderrText.trim().slice(0, 300) || `${provider} CLI 退出码 ${code}`));
      } else {
        sendSse(controller, {
          type: "done",
          outputText: fullText,
          engine: `cli:${provider}`,
        });
        resolve();
      }
    });
  });
}

export async function POST(request: NextRequest) {
  const body = (await request.json()) as RunRequestBody;
  if (!body.prompt || !body.prompt.trim()) {
    return new Response(JSON.stringify({ error: "prompt 不能为空" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { settings } = readRawEngineConfig();
  const mode = body.engineOverride ?? settings.mode;
  const cliProvider = body.cliOverride ?? settings.cliProvider;
  const { system, user } = buildContextPrompt(body);

  const stream = new ReadableStream({
    async start(controller) {
      try {
        if (mode === "api") {
          await runViaApi(controller, system, user, request.signal);
        } else {
          const combined = `${system}\n\n---\n\n${user}`;
          await runViaCli(controller, cliProvider, combined, settings.cliModel, request.signal);
        }
      } catch (err) {
        sendSse(controller, {
          type: "error",
          message: err instanceof Error ? err.message : "Agent 执行失败",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
