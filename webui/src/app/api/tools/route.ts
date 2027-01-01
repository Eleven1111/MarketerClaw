import { NextRequest, NextResponse } from "next/server";
import { rejectForeignRequest } from "@/lib/task-http";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

export const dynamic = "force-dynamic";

const REPO_ROOT = path.resolve(process.cwd(), "..");
const CALC_SCRIPT = path.join(REPO_ROOT, "scripts", "calc-marketing.mjs");
const CSV_SCRIPT = path.join(REPO_ROOT, "scripts", "analyze-csv.mjs");

export async function POST(request: NextRequest) {
  const rejected = rejectForeignRequest(request, { requireJson: true });
  if (rejected) return rejected;
  let tempFile: string | null = null;
  try {
    const body = (await request.json()) as {
      tool: "unit-econ" | "gpm" | "csv-anomaly" | "csv-rfm";
      params?: Record<string, number | string>;
      csvText?: string;
    };

    if (body.tool === "unit-econ") {
      const p = body.params ?? {};
      const args = [
        "unit-econ",
        "--price",
        String(p.price ?? 299),
        "--cogs",
        String(p.cogs ?? 85),
        "--shipping",
        String(p.shipping ?? 12),
        "--platform-pct",
        String(p.platformPct ?? 5),
        "--payment-pct",
        String(p.paymentPct ?? 0.6),
        "--return-pct",
        String(p.returnPct ?? 8),
        "--return-shipping", String(p.returnShipping ?? 0),
        "--scrap-pct", String(p.scrapPct ?? 0),
        "--nonrefundable-payment-pct", String(p.nonrefundablePaymentPct ?? 0),
        "--target-margin-pct",
        String(p.targetMarginPct ?? 15),
      ];
      const out = execFileSync("node", [CALC_SCRIPT, ...args], {
        cwd: REPO_ROOT,
        encoding: "utf-8",
        timeout: 5000,
      });
      return NextResponse.json({ ok: true, result: JSON.parse(out) });
    }

    if (body.tool === "gpm") {
      const p = body.params ?? {};
      const args = [
        "gpm",
        "--gmv",
        String(p.gmv ?? 50000),
        "--views",
        String(p.views ?? 100000),
        "--clicks",
        String(p.clicks ?? 6000),
        "--orders",
        String(p.orders ?? 220),
        "--ad-spend",
        String(p.adSpend ?? 12000),
      ];
      const out = execFileSync("node", [CALC_SCRIPT, ...args], {
        cwd: REPO_ROOT,
        encoding: "utf-8",
        timeout: 5000,
      });
      return NextResponse.json({ ok: true, result: JSON.parse(out) });
    }

    if (body.tool === "csv-anomaly" || body.tool === "csv-rfm") {
      if (!body.csvText || !body.csvText.trim()) {
        return NextResponse.json({ error: "请先上传或粘贴 CSV 数据" }, { status: 400 });
      }
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-csv-"));
      tempFile = path.join(tmpDir, "input.csv");
      fs.writeFileSync(tempFile, body.csvText.trim() + "\n", "utf-8");

      const subCmd = body.tool === "csv-rfm" ? "rfm" : "anomaly";
      const args = [subCmd, tempFile];
      if (subCmd === "anomaly") {
        if (body.params?.seasonalPeriod === 7) args.push("--window", "28", "--seasonal-period", "7");
        else args.push("--window", "7");
      }
      if (body.params?.metric) args.push("--metric", String(body.params.metric));
      if (body.params?.date) args.push("--date", String(body.params.date));

      const out = execFileSync("node", [CSV_SCRIPT, ...args], {
        cwd: REPO_ROOT,
        encoding: "utf-8",
        timeout: 10000,
      });
      try {
        return NextResponse.json({ ok: true, result: JSON.parse(out) });
      } catch {
        return NextResponse.json({ ok: true, result: { raw: out } });
      }
    }

    return NextResponse.json({ error: `Unknown tool: ${body.tool}` }, { status: 400 });
  } catch (err: unknown) {
    const execErr = err as { stderr?: string; stdout?: string; message?: string };
    const rawMsg = (execErr.stderr || execErr.stdout || execErr.message || "计算执行失败")
      .replace(/^\[[^\]]+\]\s*Error:\s*/i, "")
      .trim();
    return NextResponse.json(
      { error: rawMsg || "数据格式有误，请检查后重试" },
      { status: 400 }
    );
  } finally {
    if (tempFile) {
      try {
        fs.rmSync(path.dirname(tempFile), { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}
