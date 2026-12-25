/** Derive a readable campaign title without another model request. */
export function campaignTitle(topic: string): string {
  const first = topic.trim().replace(/\s+/g, " ").split(/[。！？!?；;\n]/)[0].trim();
  const cleaned = first.replace(/^(请|麻烦|帮我|帮忙|我要|我想|给我|为我|帮我写|请帮我)+\s*/u, "").trim();
  const title = cleaned || first || "快速生成任务";
  const chars = Array.from(title);
  return chars.length > 24 ? chars.slice(0, 24).join("").trimEnd() + "…" : title;
}
