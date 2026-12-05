import { NextRequest, NextResponse } from "next/server";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

export const dynamic = "force-dynamic";

const REPO_ROOT = path.resolve(process.cwd(), "..");
const CHECK_DELIVERABLE_SCRIPT = path.join(REPO_ROOT, "scripts", "check-deliverable.mjs");
const COMPLIANCE_SCRIPT = path.join(REPO_ROOT, "scripts", "compliance-scanner.mjs");

interface ComplianceFinding {
  severity: "blocker" | "warning";
  category: string;
  message: string;
  matched?: string;
  line?: number;
}

function runJsonScript(script: string, args: string[]): Record<string, unknown> {
  try {
    const out = execFileSync("node", [script, ...args], {
      cwd: REPO_ROOT,
      encoding: "utf-8",
      timeout: 8000,
    });
    return JSON.parse(out) as Record<string, unknown>;
  } catch (err: unknown) {
    const execErr = err as { stdout?: string; stderr?: string; message?: string };
    if (execErr.stdout) {
      try {
        return JSON.parse(execErr.stdout) as Record<string, unknown>;
      } catch {
        // fall through
      }
    }
    throw new Error(execErr.stderr || execErr.message || "Compliance script failed");
  }
}

export async function POST(request: NextRequest) {
  let tempFile: string | null = null;
  try {
    const body = (await request.json()) as {
      content?: string;
      fileName?: string;
      campaignSlug?: string;
      filePath?: string;
    };

    let targetPath: string;
    let asName = body.fileName || "copy.md";

    if (body.campaignSlug && body.filePath) {
      const baseDir = path.resolve(REPO_ROOT, "campaigns", body.campaignSlug);
      const resolved = path.resolve(baseDir, body.filePath);
      if (!resolved.startsWith(baseDir + path.sep)) {
        return NextResponse.json({ error: "Invalid path" }, { status: 400 });
      }
      if (!fs.existsSync(resolved)) {
        return NextResponse.json({ error: "File not found" }, { status: 404 });
      }
      targetPath = resolved;
      asName = body.filePath;
    } else if (typeof body.content === "string") {
      const safeName = path.basename(asName).replace(/[^a-zA-Z0-9._-]/g, "_") || "copy.md";
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-scan-"));
      tempFile = path.join(tmpDir, safeName);
      fs.writeFileSync(tempFile, body.content, "utf-8");
      targetPath = tempFile;
    } else {
      return NextResponse.json(
        { error: "请提供待扫描文案或指定战役文件" },
        { status: 400 }
      );
    }

    const deliv = runJsonScript(CHECK_DELIVERABLE_SCRIPT, [targetPath, "--json"]);
    const comp = runJsonScript(COMPLIANCE_SCRIPT, [targetPath, "--placeholders", "--json"]);

    const findings: ComplianceFinding[] = [];

    const compIssues = Array.isArray(comp.compliance) ? comp.compliance : [];
    for (const item of compIssues) {
      const rec = item as Record<string, unknown>;
      findings.push({
        severity: "blocker",
        category: String(rec.rule || rec.category || "合规红线"),
        message: String(rec.message || rec.reason || rec.detail || rec.match || "检测到疑似违规表述，请核对修改"),
        matched: rec.match ? String(rec.match) : undefined,
        line: typeof rec.line === "number" ? rec.line : undefined,
      });
    }

    const placeholders = Array.isArray(comp.placeholders) ? comp.placeholders : [];
    const seenKeys = new Set<string>();
    for (const item of placeholders) {
      const rec = typeof item === "string" ? { token: item } : (item as Record<string, unknown>);
      const token = String(rec.token || rec.match || rec.placeholder || "");
      const snippet = rec.snippet ? `（原文：${String(rec.snippet).trim()}）` : "";
      const key = `placeholder:${rec.line ?? ""}:${token}`;
      seenKeys.add(key);
      findings.push({
        severity: "blocker",
        category: "未替换占位符",
        message: `检测到残留占位符 ${token}${snippet}`,
        matched: token || undefined,
        line: typeof rec.line === "number" ? rec.line : undefined,
      });
    }

    const blockers = Array.isArray(deliv.blockers) ? deliv.blockers : [];
    for (const b of blockers) {
      if (b && typeof b === "object") {
        const rec = b as Record<string, unknown>;
        const detail = String(rec.detail || rec.message || rec.reason || "");
        const type = String(rec.type || "交付阻断项");
        if (type === "placeholder" && placeholders.length > 0) continue;
        const msg = detail || "存在未通过的交付门禁项，请检查文档完整性";
        if (!findings.some((f) => f.message === msg)) {
          findings.push({
            severity: "blocker",
            category: type === "compliance" ? "合规红线" : "交付阻断项",
            message: msg,
            line: typeof rec.line === "number" ? rec.line : undefined,
          });
        }
      } else {
        const msg = String(b);
        if (!findings.some((f) => f.message === msg)) {
          findings.push({
            severity: "blocker",
            category: "交付阻断项",
            message: msg,
          });
        }
      }
    }

    const warningsObj = (deliv.warnings ?? {}) as Record<string, unknown[]>;
    const warnLabels: Record<string, string> = {
      phrases: "禁用词 / AI腔",
      citations: "数据来源标注",
      missingFields: "建议补充字段",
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
      blockerCount,
      warningCount,
      findings,
      file: asName,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "合规扫描失败" },
      { status: 500 }
    );
  } finally {
    if (tempFile) {
      try {
        fs.rmSync(path.dirname(tempFile), { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}
