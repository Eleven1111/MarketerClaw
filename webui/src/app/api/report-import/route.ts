import { execFile } from "node:child_process";
import path from "node:path";
import { foreignOrigin } from "@/lib/task-http";

export const dynamic = "force-dynamic";

function extract(input: Buffer, format: string, plainText: boolean) {
  const image = ["png", "jpg", "jpeg"].includes(format);
  const documentFile = format === "docx" || format === "pdf";
  const script = path.join(process.cwd(), "scripts", image ? "read-screenshot.swift" : documentFile ? "read-document.py" : "read-report.py");
  const args = image ? [script, plainText ? "text" : "table"] : ["-I", script, format];
  return new Promise<string>((resolve, reject) => {
    const child = execFile(image ? "swift" : "python3", args, {
      timeout: 120000, maxBuffer: 8 * 1024 * 1024, encoding: "utf8",
    }, (err, stdout, stderr) => {
      if (!err && stdout.trim()) return resolve(stdout.trim());
      const message = stderr.trim();
      if (format === "pdf" && !err) return reject(new Error("PDF 没有可提取的文字，请上传页面截图。"));
      reject(new Error(/^[\u4e00-\u9fff][^\n]{0,160}$/.test(message) ? message :
        image && plainText ? "截图识别失败，请在装有 Swift 的 Mac 上使用清晰的截图。"
          : documentFile ? "文档读取失败，请检查文件或直接粘贴正文。"
          : image ? "无法识别截图。请在装有 Swift 的 Mac 上使用清晰的表格截图，或改用 CSV。"
          : "表格读取失败。请检查文件和本机 Python 环境，或另存为 CSV。"));
    });
    // A reader may reject the format before consuming the whole file.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

export async function POST(request: Request) {
  const fail = (error: string, status = 400) => Response.json({ error }, { status });
  if (foreignOrigin(request)) return fail("不允许跨站导入", 403);
  const format = request.headers.get("x-report-format") || "";
  const plainText = request.headers.get("x-import-mode") === "text";
  if (plainText) {
    if (!["xlsx", "csv", "tsv", "docx", "pdf", "png", "jpg", "jpeg"].includes(format)) return fail("请选择表格、Word（DOCX）、PDF 或截图。");
  } else if (!["xlsx", "csv", "tsv", "png", "jpg", "jpeg"].includes(format)) return fail("请选择表格或截图。");
  const size = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || size > 5 * 1024 * 1024) return fail("请选择 5 MB 以内的非空文件。", 413);
  try {
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length !== size) return fail("文件不完整，请重新选择。");
    return Response.json({ text: await extract(bytes, format, plainText) });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "导入失败，请重新选择。");
  }
}
