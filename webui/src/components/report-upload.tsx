"use client";

import { useRef, useState } from "react";

interface Props {
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onImport: (text: string) => void;
  onError: (message: string) => void;
  limit?: number;
  material?: string;
}

export function ReportUpload({ disabled, onBusy, onImport, onError, limit, material }: Props) {
  const [reading, setReading] = useState("");
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const formats = ["csv", "tsv", "xlsx", "png", "jpg", "jpeg"];
  if (material) formats.push("txt", "md", "docx", "pdf");

  async function read(files: FileList) {
    if (disabled || reading || !files.length) return;
    if (files.length !== 1) return onError("一次请选择一个文件。");
    const file = files[0];
    const format = file.name.split(".").pop()?.toLowerCase() || "";
    if (!formats.includes(format)) return onError("文件格式不支持，请选择下方列出的格式。");
    if (!file.size || file.size > 5 * 1024 * 1024) return onError("请选择 5 MB 以内的非空文件。");
    setReading(file.name);
    onBusy(true);
    onError("");
    try {
      let text: string;
      if (["txt", "md", "csv"].includes(format)) {
        const bytes = await file.arrayBuffer();
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim();
        } catch {
          text = new TextDecoder("gb18030", { fatal: true }).decode(bytes).trim();
        }
      } else {
        const response = await fetch("/api/report-import", {
          method: "POST", headers: { "X-Report-Format": format, "X-Import-Mode": material ? "text" : "table" }, body: file,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        text = data.text;
      }
      if (!text || text.includes("\0")) throw new Error("没有读到有效文字，请检查文件。");
      if (limit && text.length > limit) throw new Error("内容太长，请精简后再上传。");
      onImport(text);
    } catch (err) {
      onError(err instanceof Error ? err.message : "读取失败，请重新选择。");
    } finally {
      setReading("");
      onBusy(false);
    }
  }

  return (
    <div>
      <input ref={input} hidden type="file" accept={formats.map(ext => "." + ext).join(",")}
        disabled={disabled} onChange={e => { if (e.target.files) void read(e.target.files); e.target.value = ""; }} />
      <button type="button" disabled={disabled} onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); void read(e.dataTransfer.files); }}
        className={`w-full rounded-2xl border border-dashed px-3 py-4 text-center transition hover:border-vermilion disabled:opacity-60 ${drag ? "border-vermilion bg-white" : "border-hairline-strong bg-paper"}`}>
        <span className="flex items-center justify-center gap-2 text-sm font-medium text-ink" aria-live="polite">
          <svg className="shrink-0 text-vermilion" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>
          <span className="truncate">{reading ? "正在读取 " + reading : material || "点击上传或拖入表格、截图"}</span>
        </span>
        <span className="mt-1 block text-xs leading-5 text-ink-muted">{material && "TXT、MD、DOCX、文字版 PDF · "}XLSX（首张表）、CSV、TSV · PNG、JPG · 5 MB 以内</span>
      </button>
    </div>
  );
}
