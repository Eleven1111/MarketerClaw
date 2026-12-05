#!/usr/bin/env node
/**
 * memory-ops.mjs — Deterministic brand-memory & profile helper (mc-memory).
 *
 * Eliminates manual line-counting by LLMs when enforcing the 100-line resident
 * layer budget and validates brand-memory.md section structure and writer permissions.
 *
 * Usage:
 *   node scripts/memory-ops.mjs init [--workspace <dir>] [--brand <slug>]
 *   node scripts/memory-ops.mjs stats [<path-to-brand-memory.md>] [--max-resident 100]
 *   node scripts/memory-ops.mjs check [<path-to-brand-memory.md>] [--max-resident 100]
 *
 * Zero external dependencies (Node built-in only).
 */

import { parseArgs } from "node:util";
import { isMain } from "./is-main.mjs";
import { readFileSync, existsSync, mkdirSync, copyFileSync, writeFileSync } from "fs";
import { resolve, join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const ARCHIVE_MARKER = "<!-- ARCHIVE BELOW";
export const MEMORY_WRITERS = {
  "## 品牌定位": ["mc-brand"],
  "## 品牌人格与语调红线": ["mc-brand"],
  "## 当前主推": [],
  "## 已验证的核心洞察": ["mc-report"],
  "## 待验证洞察": ["mc-insight"],
  "## Campaign 历史": ["mc-brand", "mc-insight", "mc-report", "mc-diagnose"],
  "## 诊断记录": ["mc-diagnose"],
  "## 历史洞察（含已过期）": [],
};
export const REQUIRED_SECTIONS = Object.keys(MEMORY_WRITERS);
const FIRST_ARCHIVE_SECTION = "## 待验证洞察";

export function writableSections(skill) {
  return REQUIRED_SECTIONS.filter(key => skill === "mc-memory" || MEMORY_WRITERS[key].includes(skill));
}

function sections(text) {
  const values = new Map([["", []]]);
  let key = "";
  for (const line of text.split("\n")) {
    if (line.startsWith("## ") || line.startsWith(ARCHIVE_MARKER)) {
      key = line.trim();
      values.set(key, []);
    } else values.get(key).push(line);
  }
  return new Map([...values].map(([name, lines]) => [name, lines.join("\n")]));
}

export function checkMemoryEdit(before, after, skill) {
  const errors = [...inspectBrandMemory(after).errors];
  const previous = sections(before);
  const next = sections(after);
  const allowed = new Set(writableSections(skill));
  if (!allowed.size) errors.push(`Unknown memory writer: ${skill}`);
  const verified = "## 已验证的核心洞察";
  const oldEntries = new Set((previous.get(verified) ?? "").split("\n").map(s => s.trim()));
  for (const line of (next.get(verified) ?? "").split("\n").map(s => s.trim())) {
    if (!line || line.startsWith("<!--") || oldEntries.has(line)) continue;
    if (!/(?:验证于|证伪于)\s*[^，,。；;\s]+[，,]\s*(?:证据|实际)[：:]\s*\S/.test(line)) {
      errors.push(`verified insight lacks campaign and evidence: ${line}`);
    }
  }
  if (skill === "mc-memory") return errors; // schema and evidence still apply during migration
  for (const key of new Set([...previous.keys(), ...next.keys()])) {
    if (previous.get(key) !== next.get(key) && !allowed.has(key)) {
      errors.push(`${skill} cannot modify ${key || "the memory header"}`);
    }
  }
  return errors;
}
export const DEFAULT_MAX_RESIDENT_LINES = 100;

export function inspectBrandMemory(text, { maxResidentLines = DEFAULT_MAX_RESIDENT_LINES } = {}) {
  const lines = String(text ?? "").split("\n");
  const markerIdx = lines.findIndex((l) => l.trimStart().startsWith(ARCHIVE_MARKER));
  const hasMarker = markerIdx >= 0;
  const residentLines = hasMarker ? markerIdx : lines.length;
  const archiveLines = hasMarker ? Math.max(0, lines.length - markerIdx - 1) : 0;

  const missingSections = REQUIRED_SECTIONS.filter(
    (h) => !lines.some((l) => l.trim() === h)
  );

  // Check section ordering for present sections
  const positions = REQUIRED_SECTIONS.map((h) => ({
    heading: h,
    idx: lines.findIndex((l) => l.trim() === h),
  })).filter((p) => p.idx >= 0);

  const outOfOrder = [];
  for (let i = 1; i < positions.length; i++) {
    if (positions[i].idx < positions[i - 1].idx) {
      outOfOrder.push(`${positions[i].heading} appears before ${positions[i - 1].heading}`);
    }
  }

  const errors = [];
  if (!hasMarker) errors.push("missing ARCHIVE BELOW marker (legacy format — migrate before writing)");
  if (lines.filter(l => l.trimStart().startsWith(ARCHIVE_MARKER)).length > 1) errors.push("duplicate ARCHIVE BELOW marker");
  const firstArchive = REQUIRED_SECTIONS.indexOf(FIRST_ARCHIVE_SECTION);
  REQUIRED_SECTIONS.forEach((heading, i) => {
    const index = lines.findIndex(l => l.trim() === heading);
    if (lines.filter(l => l.trim() === heading).length > 1) errors.push(`duplicate section: ${heading}`);
    if (index >= 0 && hasMarker && (i < firstArchive) !== (index < markerIdx)) {
      errors.push(`section on wrong side of archive marker: ${heading}`);
    }
  });
  if (missingSections.length) errors.push(`missing section(s): ${missingSections.join(", ")}`);
  if (outOfOrder.length) errors.push(`section order mismatch: ${outOfOrder.join("; ")}`);
  if (residentLines > maxResidentLines) {
    errors.push(`resident layer has ${residentLines} lines (budget: <= ${maxResidentLines}) — archive old items`);
  }

  return {
    ok: errors.length === 0,
    totalLines: lines.length,
    residentLines,
    archiveLines,
    maxResidentLines,
    overBudget: residentLines > maxResidentLines,
    hasMarker,
    missingSections,
    outOfOrder,
    errors,
  };
}

function brandMemoryPath(workspace, brand) {
  if (brand != null && (typeof brand !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(brand))) {
    throw Error("Invalid brand slug");
  }
  return join(workspace, "memory", brand ?? "", "brand-memory.md");
}

export function readMemoryLayer({ workspace = process.env.MC_WORKSPACE ?? process.cwd(), brand, brief, layer = "resident" } = {}) {
  if (brief && brand) throw Error("Use one brand selector: --brand or --brief");
  if (brief) {
    const source = readFileSync(brief, "utf8").replaceAll("\r\n", "\n");
    const front = source.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    const field = (front ? front[1] : source.split(/\n\s*\n/)[0]).match(/^brand:[ \t]*(.+?)[ \t]*$/m);
    if (field) brand = field[1].trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  if (!["resident", "archive"].includes(layer)) throw Error("Expected --layer resident or archive");
  const text = readFileSync(brandMemoryPath(workspace, brand), "utf8");
  const marker = /^[ \t]*<!-- ARCHIVE BELOW[^\n]*(?:\n|$)/gm;
  const matches = [...text.matchAll(marker)];
  if (matches.length !== 1) throw Error("Expected one archive boundary; preview migration before reading layers");
  const { index, 0: boundary } = matches[0];
  return layer === "resident" ? text.slice(0, index) : text.slice(index + boundary.length);
}

export function initMemoryFiles({ workspace = process.env.MC_WORKSPACE ?? process.cwd(), brand = null } = {}) {
  const created = [];
  const skipped = [];

  const sourceSeeds = join(ROOT, "memory");
  const installedSeeds = join(ROOT, "scripts", "memory-seeds");
  const seedDir = existsSync(join(sourceSeeds, "brand-memory.seed.md")) ? sourceSeeds : installedSeeds;
  const brandSeed = join(seedDir, "brand-memory.seed.md");
  const profileSeed = join(seedDir, "default", "profile.seed.md");

  const brandTarget = brandMemoryPath(workspace, brand);
  const profileTarget = join(workspace, "memory", "default", "profile.md");

  for (const [seed, target] of [
    [brandSeed, brandTarget],
    [profileSeed, profileTarget],
  ]) {
    if (existsSync(target)) {
      skipped.push(target);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(seed, target);
    created.push(target);
  }
  return { created, skipped };
}

const VERIFIED = "## 已验证的核心洞察";
const PENDING = "## 待验证洞察";
const HISTORY = "## 历史洞察（含已过期）";
const evidencePattern = /(?:验证于\s*[^，,。；;\s]+[，,]\s*证据[：:]|证伪于\s*[^，,。；;\s]+[，,]\s*实际[：:])\s*\S/u;
const markerLine = "<!-- ARCHIVE BELOW · 常驻层到此为止，以下为档案层，按需加载 -->";
const legacySections = {
  "## 品牌核心": "## 品牌定位", "## 品牌声音": "## 品牌人格与语调红线",
  "## 已验证洞察": PENDING, "## 踩过的雷": PENDING,
};

function memoryHeadings(lines) {
  const found = [];
  let fence = "", comment = false;
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (fence) {
      if (line.trim().startsWith(fence) && line.trim().split("").every(c => c === fence[0])) fence = "";
      return;
    }
    if (comment) {
      if (line.includes("-->")) comment = false;
      return;
    }
    const delim = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (delim) { fence = delim[1]; return; }
    if (line.trimStart().startsWith(ARCHIVE_MARKER)) found.push({ i, key: ARCHIVE_MARKER });
    else if (/^##\s+\S/.test(line)) found.push({ i, key: line.trim() });
    if (line.includes("<!--") && !line.includes("-->", line.indexOf("<!--") + 4)) comment = true;
  });
  return found;
}

function memoryParts(text) {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  if (/\r(?!\n)/.test(text) || (eol === "\r\n" && /(?<!\r)\n/.test(text))) {
    throw Error("mixed line endings; no preview generated");
  }
  const lines = text.split(eol);
  const trailing = lines.length > 1 && lines.at(-1) === "";
  if (trailing) lines.pop();
  const headings = memoryHeadings(lines);
  const parts = [{key: "", i: -1}, ...headings].map((h, j) => ({
    ...h, title: lines[h.i], lines: lines.slice(h.i + 1, headings[j]?.i ?? lines.length),
  }));
  const render = () => parts.flatMap(p => p.key ? [p.title, ...p.lines] : p.lines).join(eol) + (trailing ? eol : "");
  return { parts, render };
}

const bullet = /^([-*+] |\d+[.)] )/;
function entries(lines) {
  const rows = [];
  for (let i = 0; i < lines.length;) {
    const start = i++;
    const first = lines[start];
    const fence = first.match(/^ {0,3}(`{3,}|~{3,})/);
    let record = false;
    if (fence) {
      while (i < lines.length && !lines[i++].trim().startsWith(fence[1])) { /* literal block */ }
    } else if (first.trimStart().startsWith("<!--")) {
      if (!first.includes("-->")) while (i < lines.length && !lines[i++].includes("-->")) { /* comment */ }
    } else if (first.trim() && !first.startsWith("|") && !/^#{1,6}\s/.test(first)) {
      record = true;
      while (i < lines.length && !bullet.test(lines[i])) {
        if (!lines[i].trim()) {
          let next = i;
          while (next < lines.length && !lines[next].trim()) next++;
          if (next === lines.length || !/^\s+\S/.test(lines[next])) break;
          i = next;
        }
        if (/^(?:<!--|\||#{1,6}\s|`{3,}|~{3,})/.test(lines[i])) break;
        i++;
      }
    }
    rows.push({ start, end: i, record, lines: lines.slice(start, i) });
  }
  return rows;
}

export function migrateBrandMemory(text) {
  const { parts, render } = memoryParts(text);
  const report = inspectBrandMemory(text, {maxResidentLines: Infinity});
  if (report.ok && !parts.some(p => Object.hasOwn(legacySections, p.key))) return text;
  const bySection = new Map(REQUIRED_SECTIONS.map(key => [key, []]));
  let archive = null;
  for (const part of parts.slice(1)) {
    if (part.key === ARCHIVE_MARKER) {
      if (archive) throw Error("duplicate archive markers; original retained");
      archive = part;
      continue;
    }
    if (!bySection.has(part.key) && !Object.hasOwn(legacySections, part.key)) {
      throw Error("unmapped legacy heading: " + part.key);
    }
    const key = legacySections[part.key] ?? part.key;
    for (const group of entries(part.lines)) {
      let dest = key;
      if (group.record && part.key === "## 已验证洞察" && evidencePattern.test(group.lines.join("\n"))) dest = VERIFIED;
      if (group.record && part.key === "## 踩过的雷") {
        group.lines[0] = group.lines[0].replace(/^(\s*(?:[-*+] |\d+[.)] )?)/, "$1风险预警：");
      }
      bySection.get(dest).push(...group.lines);
    }
  }
  parts.splice(1);
  for (const key of REQUIRED_SECTIONS) {
    if (key === PENDING) parts.push(archive ?? {key: ARCHIVE_MARKER, title: markerLine, lines: []});
    parts.push({key, title:key, lines:bySection.get(key)});
  }
  return render();
}

function checkedDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw Error("expected a valid --date YYYY-MM-DD");
  return date;
}
function oneLine(value, field) {
  if (typeof value !== "string" || !value.trim() || /[\r\n]/.test(value)) throw Error("expected one nonempty line for " + field);
  return value.trim();
}

export function previewMemory(text, operation, options = {}) {
  if (operation === "migrate") return migrateBrandMemory(text);
  const schema = inspectBrandMemory(text, { maxResidentLines: Infinity });
  if (!schema.ok) throw Error(schema.errors.join("; "));
  const {parts, render} = memoryParts(text);
  const partFor = key => parts.find(p => p.key === key);
  if (operation === "archive") {
    const date = checkedDate(options.date);
    const archived = [];
    for (const key of REQUIRED_SECTIONS.slice(0, REQUIRED_SECTIONS.indexOf(PENDING))) {
      const part = partFor(key);
      part.lines = entries(part.lines).flatMap(group => {
        if (group.record && /📌 状态：已过期|⚠️ 已被 [^\n]+取代/.test(group.lines.join("\n"))) {
          archived.push(...group.lines);
          return [];
        }
        return group.lines;
      });
    }
    if (archived.length) {
      partFor(HISTORY).lines.push(...archived);
      const preamble = parts[0].lines;
      const previous = preamble.findIndex(line => /^> 最近压缩：/.test(line));
      const index = previous < 0 ? preamble.push("") - 1 : previous;
      preamble[index] = `> 最近压缩：${date}，常驻层 ${inspectBrandMemory(render()).residentLines} 行`;
    }
  } else {
    const n = Number(options.line);
    const part = parts.find(p => n > p.i + 1 && n <= p.i + p.lines.length + 1);
    const entry = part && entries(part.lines).find(g => g.record && pLine(part, g) === n);
    if (!entry || !REQUIRED_SECTIONS.includes(part.key)) throw Error("--line must select the first line of a memory entry");
    const old = entry.lines.join("\n");
    const last = entry.end - 1;
    if (operation === "supersede") {
      const date = checkedDate(options.date);
      const replacement = "- " + date + " — " + oneLine(options.entry, "--entry");
      const tag = `⚠️ 已被 ${date} 的记录取代，见下方`;
      if (old.includes(tag) && part.lines.includes(replacement)) return text;
      if (/⚠️ 已被 [^\n]+取代/.test(old)) throw Error("entry already superseded");
      part.lines[last] += " " + tag;
      part.lines.push(replacement);
    } else if (operation === "resolve") {
      if (part.key !== PENDING) throw Error("resolve requires an entry in " + PENDING);
      if (!["verified","refuted"].includes(options.outcome)) throw Error("expected --outcome verified or refuted");
      const campaign = oneLine(options.campaign, "--campaign");
      if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(campaign)) throw Error("invalid campaign slug");
      const result = options.outcome === "verified" ? "验证" : "证伪";
      const evidence = oneLine(options.evidence, "--evidence");
      const conclusion = oneLine(options.entry ?? entry.lines[0].replace(bullet, "").replace(/（待验证[，,].*?）\s*$/, ""), "--entry");
      const finding = `- ${conclusion} — ${result}于 ${campaign}，${result === "验证" ? "证据" : "实际"}：${evidence}`;
      const tag = `⚠️ 已于 ${campaign} ${result}`;
      const resident = partFor(VERIFIED).lines;
      if (old.includes(tag) && resident.includes(finding)) return text;
      if (/⚠️ 已于 \S+ (?:验证|证伪)/.test(old)) throw Error("entry already resolved");
      part.lines[last] += " " + tag;
      if (!resident.includes(finding)) resident.push(finding);
    } else throw Error("unsupported operation: " + operation);
  }
  const next = render();
  const errors = checkMemoryEdit(text, next, "mc-memory");
  if (errors.length) throw Error(errors.join("; "));
  return next;
}

function pLine(part, entry) { return part.i + 2 + entry.start; }

// ── CLI ───────────────────────────────────────────────────────────────────────

function getArg(args, flag, fallback = null) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (["migrate", "supersede", "resolve", "archive"].includes(cmd)) {
    try {
      if (!args[1] || args[1].startsWith("--")) throw Error("expected a source Markdown path");
      const options = {};
      const allowed = { migrate: [], archive: ["date"], supersede: ["line","date","entry"], resolve: ["line","outcome","campaign","evidence","entry"] };
      for (let i = 2; i < args.length; i += 2) {
        const key = args[i].slice(2);
        if (!args[i].startsWith("--") || ![...allowed[cmd], "out"].includes(key) || !args[i+1] || Object.hasOwn(options, key)) {
          throw Error("unexpected or incomplete option: " + args[i]);
        }
        options[key] = args[i+1];
      }
      const preview = previewMemory(readFileSync(args[1], "utf8"), cmd, options);
      if (options.out) writeFileSync(options.out, preview, {flag: "wx", mode: 0o600});
      else process.stdout.write(preview);
    } catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
    process.exit(process.exitCode ?? 0);
  }

  if (cmd === "read") {
    try {
      const options = { workspace: { type: "string" }, brand: { type: "string" }, brief: { type: "string" }, layer: { type: "string" } };
      process.stdout.write(readMemoryLayer(parseArgs({ args: args.slice(1), options }).values));
    } catch (error) {
      process.stderr.write(error.message + "\n");
      process.exitCode = 1;
    }
    process.exit(process.exitCode ?? 0);
  }

  if (cmd === "init") {
    const workspace = getArg(args, "--workspace", process.env.MC_WORKSPACE ?? process.cwd());
    const brand = getArg(args, "--brand", null);
    const res = initMemoryFiles({ workspace, brand });
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    process.exit(0);
  }

  if (cmd === "stats" || cmd === "check") {
    const ws = getArg(args, "--workspace", process.env.MC_WORKSPACE ?? process.cwd());
    const brand = getArg(args, "--brand", null);
    const target = args[1] && !args[1].startsWith("--")
      ? args[1]
      : brandMemoryPath(ws, brand);
    const maxResidentLines = Number(getArg(args, "--max-resident", String(DEFAULT_MAX_RESIDENT_LINES)));
    if (!existsSync(target)) {
      process.stderr.write(`[memory-ops] File not found: ${target}\n`);
      process.exit(1);
    }
    const content = readFileSync(target, "utf-8");
    const report = inspectBrandMemory(content, { maxResidentLines });
    const writer = getArg(args, "--writer");
    const before = getArg(args, "--before");
    if (writer || before) {
      if (!writer || !before || !existsSync(before)) {
        report.errors.push("writer checks require --writer <skill> and --before <original-file>");
      } else {
        report.errors.push(...checkMemoryEdit(readFileSync(before, "utf8"), content, writer));
      }
      report.errors = [...new Set(report.errors)];
      report.ok = report.errors.length === 0;
    }
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    process.exit(cmd === "check" && !report.ok ? 1 : 0);
  }

  process.stderr.write("Usage: memory-ops.mjs <init|read|stats|check|migrate|supersede|resolve|archive> [path] [options]; edits print Markdown or use --out NEWFILE\n");
  process.exit(1);
}
