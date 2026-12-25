#!/usr/bin/env node
import { join } from "node:path";
import { readFileSync, lstatSync } from "node:fs";
import { isMain } from "./is-main.mjs";

const present = value => typeof value === "string" && value.trim().length > 0;

// A substring match verifies transcription only. Interpretation always needs review.
export function checkVoiceEvidence(input) {
  const errors = [];
  const records = [];
  const sources = new Map();
  if (!Array.isArray(input?.sources) || !input.sources.length) errors.push("缺少来源 sources");
  if (!Array.isArray(input?.entries) || !input.entries.length) errors.push("缺少原话 entries");
  if (errors.length) return { ok: false, errors, records };

  input.sources.forEach((source, index) => {
    const at = `sources[${index}]`;
    if (!present(source?.id) || !present(source.text)) errors.push(`${at} 缺少来源编号或原文`);
    else if (sources.has(source.id)) errors.push(`${at} 来源编号重复`);
    else if (source.redacted !== true) errors.push(`${at} 未确认脱敏`);
    else sources.set(source.id, source);
  });
  if (errors.length) return { ok: false, errors, records };

  input.entries.forEach((entry, index) => {
    const at = `entries[${index}]`;
    const source = sources.get(entry?.source);
    if (!source) return errors.push(`${at} 找不到来源`);
    if (!present(entry.quote) || !source.text.includes(entry.quote)) {
      return errors.push(`${at} 原话须逐字出自指定来源`);
    }
    const inference = value => present(value) ? `[推断] ${value.trim()}` : "未提及";
    records.push({
      原话: entry.quote, 来源: source.id,
      购买阻力: inference(entry.barrier), 切换动机: inference(entry.switchMotive),
      记忆建议: source.allowMemory === true ? "候选，复核后可归档至待验证洞察" : "无明确许可，不写入",
    });
  });
  return { ok: !errors.length, errors, records: errors.length ? [] : records };
}

if (isMain(import.meta.url)) {
  try {
    const result = checkVoiceEvidence(JSON.parse(readFileSync(process.argv[2], "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch {
    console.error("请提供可读取的 JSON 文件：node voice-evidence.mjs <voice.json>");
    process.exitCode = 1;
  }
}

// Bind the visible draft to the reviewed source when voice.json exists;
// otherwise validate the structured quote fields and [推断] labels in place.
export function checkVoiceDraft(body, directory) {
  const file = join(directory, "voice.json");
  const stat = lstatSync(file, { throwIfNoEntry: false });
  const actual = Array.from(body.matchAll(/^[ \t]*(?:[-*] )?(原话|来源|购买阻力|切换动机|记忆建议)[：:](.*)$/gmu),
    ([, key, value]) => [key, value.trim()]);
  if (!stat) {
    const keys = ["原话", "来源", "购买阻力", "切换动机", "记忆建议"];
    if (!actual.length || actual.length % keys.length !== 0) {
      return "请按原话、来源、购买阻力、切换动机、记忆建议成组列出用户原话";
    }
    for (let i = 0; i < actual.length; i += keys.length) {
      for (let k = 0; k < keys.length; k++) {
        const [key, value] = actual[i + k];
        if (key !== keys[k] || !present(value)) {
          return "请按原话、来源、购买阻力、切换动机、记忆建议成组填写有效内容";
        }
        if ((key === "购买阻力" || key === "切换动机") && value !== "未提及" && !value.includes("[推断]")) {
          return `${key}须标注 [推断] 或写「未提及」`;
        }
      }
    }
    return;
  }
  try {
    if (!stat.isFile()) throw Error();
    const result = checkVoiceEvidence(JSON.parse(readFileSync(file, "utf8")));
    if (!result.ok) return result.errors.join("，");
    const expected = result.records.flatMap(record => Object.entries(record));
    if (actual.length !== expected.length || expected.some(([key, value], i) =>
      actual[i][0] !== key || actual[i][1] !== value.trim())) return "按 voice.json 的核验结果逐条保留原话、来源、推断和许可";
  } catch {
    return "请提供同目录有效的 voice.json 普通文件";
  }
}
