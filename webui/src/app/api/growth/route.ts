import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import { analyzeActivation } from "../../../../../scripts/activation.mjs";
import { pricingExperiment } from "../../../../../scripts/pricing-experiment.mjs";
import { checkVoiceEvidence } from "../../../../../scripts/voice-evidence.mjs";
import { freeToolPilot } from "../../../../../scripts/skill-requirements.mjs";

const maxBytes = 256 * 1024;

function error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  const reader = request.body?.getReader();
  if (!reader) return error("请提供 JSON 请求体");

  let body;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let json = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return error("请求体不能超过 256 KiB", 413);
      }
      json += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(json + decoder.decode());
  } catch {
    return error("请提供有效的 JSON");
  }

  const { mode, input } = body ?? {};
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return error("input 必须是 JSON 对象");
  }

  try {
    switch (mode) {
      case "activation":
        return NextResponse.json({ result: analyzeActivation(input) });
      case "pricing":
        return NextResponse.json({ result: pricingExperiment(input) });
      case "free-tool":
        return NextResponse.json({ result: freeToolPilot(input) });
      case "voice": {
        const result = checkVoiceEvidence(input);
        if (!result.ok) return error(result.errors.slice(0, 5).join("，"), 422);
        return NextResponse.json({ result });
      }
      default:
        return error("不支持此分析模式");
    }
  } catch {
    return error("数据不符合分析要求，请对照示例检查字段、数值与时间范围", 422);
  }
}
