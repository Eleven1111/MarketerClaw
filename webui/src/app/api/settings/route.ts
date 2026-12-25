import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import {
  readRawEngineConfig,
  saveEngineSettings,
  type EngineSettingsUpdate,
} from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { settings, detectedClis } = readRawEngineConfig();
    return NextResponse.json({ settings, detectedClis });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read settings" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  try {
    const body = (await request.json()) as EngineSettingsUpdate;
    const settings = saveEngineSettings(body);
    const { detectedClis } = readRawEngineConfig();
    return NextResponse.json({ ok: true, settings, detectedClis });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save settings";
    const status = /API Base URL|API Key/.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PUT(request: NextRequest) {
  const rejected = rejectForeignRequest(request);
  if (rejected) return rejected;
  try {
    const { settings, apiKey, detectedClis } = readRawEngineConfig();
    if (settings.mode === "cli") {
      const cli = detectedClis.find((c) => c.id === settings.cliProvider);
      if (!cli?.available) {
        return NextResponse.json(
          {
            ok: false,
            message: `本机未检测到 ${settings.cliProvider} CLI，请先安装或切换到其他引擎`,
          },
          { status: 200 }
        );
      }
      return NextResponse.json({
        ok: true,
        message: `已就绪：${cli.label} (${cli.path}) · 支持 ${cli.modeHint} 模式`,
      });
    }

    if (!apiKey) {
      return NextResponse.json({
        ok: false,
        message: "尚未配置 API Key，请先填入并保存",
      });
    }
    if (!settings.apiModel) {
      return NextResponse.json({
        ok: false,
        message: "请填写模型名称（Model ID）后再测试连接",
      });
    }

    const base = settings.apiBaseUrl.replace(/\/+$/, "");
    let url = `${base}/chat/completions`;
    let headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    let payload: unknown = {
      model: settings.apiModel,
      messages: [{ role: "user", content: "Reply with OK" }],
      max_tokens: 8,
    };

    if (settings.apiProtocol === "anthropic") {
      url = `${base}/messages`;
      headers = {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      };
      payload = {
        model: settings.apiModel,
        max_tokens: 8,
        messages: [{ role: "user", content: "Reply with OK" }],
      };
    } else if (settings.apiProtocol === "gemini") {
      url = `${base}/models/${encodeURIComponent(settings.apiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      headers = { "Content-Type": "application/json" };
      payload = {
        contents: [{ parts: [{ text: "Reply with OK" }] }],
      };
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      const errText = (await res.text()).slice(0, 240);
      return NextResponse.json({
        ok: false,
        message: `接口返回 ${res.status}：${errText}`,
      });
    }

    return NextResponse.json({
      ok: true,
      message: `API 连接成功（${settings.apiProtocol} · ${settings.apiModel}）`,
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      message: err instanceof Error ? err.message : "连接测试失败",
    });
  }
}
