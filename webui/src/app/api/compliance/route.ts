import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import { checkDeliverable } from "../../../../../scripts/check-deliverable.mjs";
import { checkCampaignText } from "@/lib/delivery";
import { readCampaignFile } from "@/lib/campaigns";
import { documentLevel, readResearchDocument, ResearchLevelError } from "@/lib/research-level";

export const dynamic = "force-dynamic";

interface ComplianceFinding {
  severity: "blocker" | "warning";
  category: string;
  message: string;
  matched?: string;
  line?: number;
}

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  try {
    const body = (await request.json()) as {
      content?: string;
      fileName?: string;
      campaignSlug?: string;
      filePath?: string;
      mode?: string;
      researchLevel?: string;
    };

    const slug = body.campaignSlug;
    const asName = (body.filePath || body.fileName || "copy.md").replace(/^\.drafts\//, "");
    const text = body.content ?? (slug && body.filePath ? readCampaignFile(slug, body.filePath) : null);
    if (typeof text !== "string") return NextResponse.json({ error: "请提供文案或战役文件" }, { status: 400 });
    const parsed = asName === "research.md" ? readResearchDocument(text) : undefined;
    const level = documentLevel(asName, slug, body.researchLevel, body.mode, parsed?.researchLevel);
    const options = { mode: level ?? body.mode, directory: "" };
    const content = parsed?.content ?? text;
    const deliv = slug
      ? checkCampaignText(slug, asName, content, options.mode)
      : checkDeliverable(content, asName, options);
    const blockerLabels: Record<string, string> = {
      compliance: "合规红线",
      placeholder: "未替换占位符",
      empty: "内容为空",
      research: "研究证据台账",
      "strategy-field": "策略必填项缺失",
      "mode-field": "专项模式必填项缺失",
    };
    const findings: ComplianceFinding[] = [];
    for (const issue of deliv.blockers) {
      findings.push({
        severity: "blocker",
        category: blockerLabels[issue.type] || issue.type,
        message: issue.detail,
        line: issue.line,
      });
    }

    const warningsObj = (deliv.warnings ?? {}) as Record<string, unknown[]>;
    const warnLabels: Record<string, string> = {
      claims: "宣传宣称初筛",
      weakContent: "内容不足",
      evidence: "证据待核",
      phrases: "禁用词 / AI腔",
      citations: "数据来源标注",
      missingFields: "建议补充字段",
      research: "研究依据建议",
      decision: "决策复核 · 暂缓采用",
      contrast: "视觉对比度",
      ice: "ICE 评分规范",
      handoff: "上下游交接",
    };

    for (const [k, list] of Object.entries(warningsObj)) {
      if (!Array.isArray(list)) continue;
      for (const w of list) {
        if (typeof w === "string") {
          findings.push({
            severity: "warning",
            category: warnLabels[k] || k,
            message: w,
          });
        } else if (w && typeof w === "object") {
          const rec = w as Record<string, unknown>;
          findings.push({
            severity: "warning",
            category: warnLabels[k] || k,
            message: String(rec.message || rec.phrase || rec.text || rec.detail || "建议优化该处表达"),
            matched: rec.phrase
              ? String(rec.phrase)
              : rec.match
                ? String(rec.match)
                : undefined,
            line: typeof rec.line === "number" ? rec.line : undefined,
          });
        }
      }
    }

    const blockerCount = findings.filter((f) => f.severity === "blocker").length;
    const warningCount = findings.filter((f) => f.severity === "warning").length;

    return NextResponse.json({
      ok: blockerCount === 0,
      checks: deliv.checks,
      decision: deliv.decision,
      researchLevel: level,
      blockerCount,
      warningCount,
      findings,
      file: asName,
    });
  } catch (err) {
    if (err instanceof ResearchLevelError) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "合规扫描失败" },
      { status: 500 }
    );
  }
}
