import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import { dispatchRequest } from "../../../../../scripts/skill-registry.mjs";
import { listCampaigns, createCampaign } from "@/lib/campaigns";
import { normalizeResearchLevel, ResearchLevelError } from "@/lib/research-level";

export const dynamic = "force-dynamic";

export function GET() {
  const campaigns = listCampaigns();
  return NextResponse.json(campaigns);
}

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  try {
    const body = await request.json();
    const rawSlug = typeof body?.slug === "string" ? body.slug : "";
    const title = typeof body?.title === "string" ? body.title.trim() : rawSlug;
    const goal = typeof body?.goal === "string" ? body.goal.trim() : "";
    const audience = typeof body?.audience === "string" ? body.audience.trim() : "";
    const platforms = Array.isArray(body?.platforms)
      ? body.platforms.filter((p: unknown): p is string => typeof p === "string" && p.trim().length > 0)
      : [];
    const suggestedSkill =
      typeof body?.suggestedSkill === "string" ? body.suggestedSkill.trim() : "mc-cmo";

    const routed: { skill: string; researchLevel?: string } = dispatchRequest(goal);
    const researchLevel = normalizeResearchLevel(body?.researchLevel) ?? normalizeResearchLevel(routed.researchLevel);
    const today = new Date().toISOString().slice(0, 10);
    const briefLines = [
      `# ${title || rawSlug}`,
      "",
      `> 创建日期：${today} | 建议入口：\`/${suggestedSkill}\``,
      "",
      ...(researchLevel ? [`> 研究档位 ${researchLevel}`, ""] : []),
      "## 战役目标",
      goal || "待补充核心营销目标与量化 KPI。",
      "",
      "## 目标人群",
      audience || "待补充目标受众与核心痛点。",
      "",
      "## 投放渠道",
      platforms.length > 0 ? platforms.map((p: string) => `- ${p}`).join("\n") : "- 待定",
      "",
      "## 下一步",
      "先确认目标和受众，再选择要做的步骤，保存第一版草稿。",
      "",
    ];

    const result = createCampaign(rawSlug, briefLines.join("\n"));
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ...result.campaign, researchLevel: researchLevel ?? "quick" }, { status: 201 });
  } catch (error) {
    if (error instanceof ResearchLevelError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "请求体格式无效" }, { status: 400 });
  }
}
