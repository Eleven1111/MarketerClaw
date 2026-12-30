import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import { execFileSync } from "child_process";
import path from "path";
import fs from "fs";
import { SKILLS, type DispatchResult } from "@/lib/types";

export const dynamic = "force-dynamic";

function resolveContractScript(): string | null {
  const candidates = [
    process.env.MC_HOME ? path.resolve(process.env.MC_HOME, "scripts", "skill-contract.mjs") : null,
    path.resolve(process.cwd(), "..", "scripts", "skill-contract.mjs"),
    path.resolve(process.cwd(), "scripts", "skill-contract.mjs"),
  ].filter((p): p is string => Boolean(p));

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  try {
    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      return NextResponse.json({ error: "请输入营销指令或需求" }, { status: 400 });
    }

    const script = resolveContractScript();
    let entry = "mc-cmo";
    let skill = "mc-cmo";
    let mode: string | undefined;
    let researchLevel: DispatchResult["researchLevel"];

    if (script) {
      try {
        const stdout = execFileSync("node", [script, "--dispatch", prompt], {
          encoding: "utf-8",
          timeout: 5000,
          cwd: path.dirname(path.dirname(script)),
        });
        const parsed = JSON.parse(stdout.trim());
        mode = parsed.mode;
        researchLevel = parsed.researchLevel;
        if (typeof parsed.entry === "string") entry = parsed.entry;
        if (typeof parsed.skill === "string") skill = parsed.skill;
      } catch {
        // Fallback to mc-cmo if script invocation fails
      }
    }

    const skillInfo = SKILLS.find((s) => s.id === skill);
    const entryInfo = SKILLS.find((s) => s.id === entry);

    const result: DispatchResult = {
      entry,
      skill,
      researchLevel,
      mode,
      skillInfo,
      entryInfo,
      command: `/${skill} ${prompt}`,
      prompt,
    };

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "路由解析失败" }, { status: 400 });
  }
}
