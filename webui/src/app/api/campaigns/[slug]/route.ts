import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getCampaign, readCampaignFile } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

const REPO_ROOT = path.resolve(process.cwd(), "..");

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
        },
      });
    }
    return NextResponse.json({ content });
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
  try {
    const body = (await request.json()) as { file?: string; content?: string };
    const file = body.file?.trim();
    if (!file || typeof body.content !== "string") {
      return NextResponse.json(
        { error: "file 和 content 不能为空" },
        { status: 400 }
      );
    }

    const baseDir = path.resolve(REPO_ROOT, "campaigns", params.slug);
    if (!fs.existsSync(baseDir)) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }
    const targetPath = path.resolve(baseDir, file);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, body.content, "utf-8");

    const updatedCampaign = getCampaign(params.slug);
    return NextResponse.json({
      ok: true,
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
