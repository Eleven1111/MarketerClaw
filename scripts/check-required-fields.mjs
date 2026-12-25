#!/usr/bin/env node
/**
 * Required brief and strategy sections. Used by check-deliverable or as a standalone lint.
 * CLI: node check-required-fields.mjs <file.md> [--as brief.md]
 */

import { visibleProse } from "./lib.mjs";
import { isMain } from "./is-main.mjs";
import { readFileSync } from "fs";
import { basename } from "path";

const BRIEF_FORM = {
  "基本信息": ["产品/服务", "项目代号", "核心目标", "KPI", "预算", "活动窗口", "重点区域"],
  "人群": ["目标人群", "人群痛点", "决策阻力"],
  "品牌": ["品牌调性", "核心卖点", "表达禁区"],
  "阵地": ["主阵地", "辅助阵地", "渠道约束"],
  "竞品": ["竞品", "阵地", "动作", "角度", "可攻击点"],
  "风险边界": [],
  "交付要求": [],
};

export function renderBlankBrief() {
  const lines = ["# {项目名} · 作战 Brief", "", "**创建时间：** {日期}", "", "---", ""];
  for (const [heading, fields] of Object.entries(BRIEF_FORM)) {
    lines.push("## " + heading, "");
    if (heading === "竞品") {
      lines.push("| " + fields.join(" | ") + " |", "|------|------|------|------|----------|", "|      |      |      |      |          |");
    } else if (!fields.length) lines.push("-");
    else for (const field of fields) {
      lines.push("- **" + field + "：**");
      if (field === "核心卖点") lines.push("  1.", "  2.", "  3.");
    }
    lines.push("");
  }
  return lines.join("\n");
}

export const REQUIRED_FIELDS = {
  "brief.md": {
    source: "mc-orchestrate 轻量战役 · 产出：brief.md",
    fields: Object.keys(BRIEF_FORM),
  },
  "strategy.md": {
    source: "mc-orchestrate 轻量战役 · 必须包含",
    fields: ["核心传播主张", "信息屋", "竞品差异化", "阶段节奏", "预算分配"],
  },
};

export function schemaFor(file) {
  return REQUIRED_FIELDS[basename(String(file ?? ""))] ?? null;
}

export function checkRequiredFields(content, file) {
  const schema = schemaFor(file);
  if (!schema) return [];

  const body = visibleProse(content);
  if (basename(file) === "strategy.md") {
    // Check the text following each label, up to the next labelled field.
    const parts = body.split(new RegExp("(" + schema.fields.join("|") + ")", "g"));
    const populated = new Set();
    for (let i = 1; i < parts.length; i += 2) {
      const value = parts[i + 1].replace(/\[(?:E\d+|推断|假设)\]/gu, "")
        .replace(/[^\p{L}\p{N}]/gu, "");
      if (value && !/^(待填|待补充|待定|暂无|TODO|TBD|NA)$/i.test(value)) populated.add(parts[i]);
    }
    return schema.fields.filter(field => !populated.has(field)).map(field => ({ field, source: schema.source }));
  }
  return schema.fields
    .filter((field) => !body.includes(field))
    .map((field) => ({ field, source: schema.source }));
}

export function formatWarnings(warnings, label = "") {
  if (warnings.length === 0) return "";
  const head = `[fields] ⚠ ${label}缺少 ${warnings.length} 个必须包含的部分（依据 ${warnings[0].source}）：\n`;
  const lines = warnings.map((w) => `  · ${w.field}`).join("\n");
  return head + lines + "\n";
}

// ── CLI ───────────────────────────────────────────────────────────────────────

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const file = args[0];
  const asIdx = args.indexOf("--as");
  const asName = asIdx >= 0 ? args[asIdx + 1] : file;

  if (!file) {
    process.stderr.write("Usage: check-required-fields.mjs <file.md> [--as brief.md]\n");
    process.exit(1);
  }
  const warnings = checkRequiredFields(readFileSync(file, "utf-8"), asName);
  process.stderr.write(formatWarnings(warnings, `${file}: `) || `[fields] ✓ ${file}\n`);
  process.exit(0);
}
