import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { rejectForeignRequest } from "@/lib/task-http";
import { checkCampaignText } from "@/lib/delivery";
import { campaignFilePath, campaignDirFor, getCampaign, readCampaignFile, growthMarker, readGrowthDocument, savedGrowthMode } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

export function GET(
  request: NextRequest,
  { params }: { params: { slug: string } }
) {
  const { searchParams } = request.nextUrl;
  const file = searchParams.get("file");
  const raw = searchParams.get("raw");

  if (file) {
    const content = readCampaignFile(params.slug, file);
    if (content === null) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    if (raw === "1" && file.toLowerCase().endsWith(".html")) {
      return new Response(content, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data: https:;",
        },
      });
    }
    return NextResponse.json(readGrowthDocument(file, content));
  }

  const campaign = getCampaign(params.slug);
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  return NextResponse.json(campaign);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { slug: string } }
) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  try {
    const body = (await request.json()) as { file?: string; content?: string; draft?: boolean; mode?: string };
    const file = body.file?.trim();
    if (!file || typeof body.content !== "string") {
      return NextResponse.json(
        { error: "file 和 content 不能为空" },
        { status: 400 }
      );
    }

    const baseDir = campaignDirFor(params.slug);
    if (!baseDir || !fs.existsSync(baseDir)) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    const isDraft = body.draft === true;
    const draftPath = campaignFilePath(params.slug, ".drafts/" + file);
    const finalPath = campaignFilePath(params.slug, file);
    if (!draftPath || !finalPath || !/^(?:content\/)?[^./\\][^/\\]*\.(md|html)$/u.test(file)) {
      return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
    }
    const parsed = readGrowthDocument(file, body.content);
    const mode = body.mode !== undefined ? (body.mode || undefined) : (parsed.mode ?? savedGrowthMode(params.slug, file));
    const marker = growthMarker(file, mode);
    if ((mode === "landing" || mode === "alternatives") && !marker) {
      return NextResponse.json({ error: "专项模式与文件不匹配" }, { status: 400 });
    }
    const report = isDraft ? null : checkCampaignText(params.slug, file, parsed.content, mode);
    if (report && !report.ok) {
      return NextResponse.json(report, { status: 422 });
    }
    const targetPath = isDraft ? draftPath : finalPath;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const stored = marker + parsed.content;
    fs.writeFileSync(targetPath, stored, "utf-8");
    if (!isDraft && fs.existsSync(draftPath) && fs.readFileSync(draftPath, "utf8") === stored) {
      fs.unlinkSync(draftPath);
    }
    const updatedCampaign = getCampaign(params.slug);
    return NextResponse.json({
      ok: true,
      draft: isDraft,
      report,
      file,
      campaign: updatedCampaign,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存失败" },
      { status: 500 }
    );
  }
}
