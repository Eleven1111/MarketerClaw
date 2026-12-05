import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { readBrandMemory } from "@/lib/campaigns";

export const dynamic = "force-dynamic";

const REPO_ROOT = path.resolve(process.cwd(), "..");
const MEMORY_FILE = path.join(REPO_ROOT, "memory", "brand-memory.md");

export function GET() {
  const memory = readBrandMemory();
  return NextResponse.json(memory);
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json()) as { content?: string };
    if (typeof body.content !== "string") {
      return NextResponse.json({ error: "content 不能为空" }, { status: 400 });
    }
    fs.mkdirSync(path.dirname(MEMORY_FILE), { recursive: true });
    fs.writeFileSync(MEMORY_FILE, body.content, "utf-8");
    const updated = readBrandMemory();
    return NextResponse.json({ ok: true, memory: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存品牌档案失败" },
      { status: 500 }
    );
  }
}
