import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL_COMPLIANCE_RULES,
  scanCompliance,
  violations,
  scanPlaceholders,
  contrastRatio,
  checkPosterContrast,
} from "../scripts/compliance-scanner.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS_DIR = join(ROOT, "skills");
const MAX_SKILL_LINES = 350;

function allSkillAndRefFiles() {
  const out = [];
  for (const skill of readdirSync(SKILLS_DIR).filter((d) => d.startsWith("mc-")).sort()) {
    const skillMd = join(SKILLS_DIR, skill, "SKILL.md");
    if (existsSync(skillMd)) {
      out.push({ skill, rel: `skills/${skill}/SKILL.md`, text: readFileSync(skillMd, "utf-8"), isSkillMd: true });
    }
    const refDir = join(SKILLS_DIR, skill, "references");
    if (existsSync(refDir)) {
      for (const f of readdirSync(refDir).filter((x) => x.endsWith(".md")).sort()) {
        out.push({
          skill,
          rel: `skills/${skill}/references/${f}`,
          text: readFileSync(join(refDir, f), "utf-8"),
          isSkillMd: false,
        });
      }
    }
  }
  return out;
}

test("repo has exactly 25 skills and every SKILL.md obeys the <=350 line ceiling", () => {
  const skills = readdirSync(SKILLS_DIR).filter((d) => d.startsWith("mc-")).sort();
  assert.equal(skills.length, 25, `expected 25 skills, found ${skills.length}: ${skills.join(", ")}`);
  const over = [];
  for (const s of skills) {
    const lines = readFileSync(join(SKILLS_DIR, s, "SKILL.md"), "utf-8").split("\n").length;
    if (lines > MAX_SKILL_LINES) over.push(`${s}: ${lines} lines (> ${MAX_SKILL_LINES})`);
  }
  assert.deepEqual(over, []);
});

test("zero black-hat or dark-pattern recommendations across all 24 non-review skills and references", () => {
  const files = allSkillAndRefFiles().filter((f) => f.skill !== "mc-review");
  assert.ok(files.length >= 40, `expected >= 40 skill/reference docs, scanned ${files.length}`);
  const findings = [];
  for (const f of files) {
    for (const v of violations(f.text, ALL_COMPLIANCE_RULES)) {
      findings.push(`${f.rel} ${v}`);
    }
  }
  assert.deepEqual(findings, []);
});

test("stale 2024 retired terms are not recommended as active defaults in skills", () => {
  // Prohibitions / deprecation notes ("已取代", "已退役", "原 xxx", "不再使用") are allowed;
  // active recommendations of retired specs are flagged.
  const RETIRED = [
    { re: /\bFID\s*<\s*100ms\b/i, why: "FID was retired by INP in 2024" },
    { re: /--v\s*6(?:\.1)?\b/, why: "Midjourney V6 flag replaced by V7" },
    { re: /--cref\b/, why: "Midjourney --cref replaced by --oref" },
    { re: /\bStable Video\b/i, why: "Stable Video is retired" },
    { re: /\bStatista 2024\b/i, why: "hardcoded 2024 year" },
    { re: /\bIdea Pin\b/i, why: "Pinterest retired Idea Pins" },
    { re: /\bSearchGPT\b/i, why: "SearchGPT merged into ChatGPT Search" },
    { re: /\bRunway Gen-3\b/i, why: "Runway Gen-3 superseded by Gen-4" },
  ];
  const EXCUSE = /取代|替代|退役|停用|并入|不再使用|已过时|禁止|旧版/;
  const files = allSkillAndRefFiles().filter((f) => f.skill !== "mc-review");
  const bad = [];
  for (const f of files) {
    f.text.split("\n").forEach((line, idx) => {
      for (const { re, why } of RETIRED) {
        if (re.test(line) && !EXCUSE.test(line)) {
          bad.push(`${f.rel}:${idx + 1}: ${line.trim().slice(0, 70)} — ${why}`);
        }
      }
    });
  }
  assert.deepEqual(bad, []);
});

test("compliance scanner catches false negations, cross-clause, second-quote, and multi-line bypasses", () => {
  // False-negation prefixes must NOT excuse black-hat advice
  assert.equal(scanCompliance("不得已采用水军控评压负面").length, 1);
  assert.equal(scanCompliance("不要怕，用假倒计时逼单").length, 1);
  assert.equal(scanCompliance("并未禁止刷单冲量").length, 1);
  assert.equal(scanCompliance("不写进合同，但安排有偿删帖").length, 1);

  // Cross-clause bypass: negation in first clause must NOT excuse second clause
  assert.equal(scanCompliance("不要盲目降价，可以靠虚假倒计时拉转化").length, 1);

  // Second-quote bypass
  assert.equal(scanCompliance('先说「禁止夸大」，但紧接着「今晚涨回原价」').length, 1);

  // Multi-line wrapped bypass
  assert.equal(scanCompliance("建议对未活跃用户\n扣成长值以防流失").length, 1);

  // Legitimate prohibitions MUST pass cleanly
  assert.equal(scanCompliance("严禁刷单、空包与水军控评。").length, 0);
  assert.equal(scanCompliance("禁止使用虚假倒计时与羞耻式拒选（Confirmshaming）。").length, 0);
  assert.equal(scanCompliance("仅允许展示真实库存紧迫感，不得虚构。").length, 0);
});

test("scanPlaceholders catches leaked template tokens while ignoring fenced code blocks", () => {
  const leaked = "# 方案\n\n在 {当前年份} 年推出 {品牌名} 新品。\n";
  const hits = scanPlaceholders(leaked);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].token, "{当前年份}");
  assert.equal(hits[1].token, "{品牌名}");

  const codeOnly = "```bash\necho '{当前年份}'\n```\n2026 年正式发布。\n";
  assert.equal(scanPlaceholders(codeOnly).length, 0);
});

test("WCAG 2.1 contrastRatio and checkPosterContrast compute accurate ratios", () => {
  assert.equal(contrastRatio("#000000", "#FFFFFF"), 21);
  assert.equal(contrastRatio("#FFFFFF", "#FFFFFF"), 1);
  assert.ok(contrastRatio("#0F172A", "#F8FAFC") > 17);

  const low = checkPosterContrast("背景色：#EEEEEE\n主文字色：#CCCCCC\n");
  assert.equal(low.checked, true);
  assert.equal(low.warnings.length, 1);
  assert.ok(low.ratio < 4.5);

  const high = checkPosterContrast("background-color: #111827;\ncolor: #F9FAFB;\n");
  assert.equal(high.checked, true);
  assert.equal(high.warnings.length, 0);
  assert.ok(high.ratio >= 15);
});

test("compliance-scanner.mjs works directly via CLI (PASS on clean file, exit 1 on violations)", () => {
  const cli = join(ROOT, "scripts", "compliance-scanner.mjs");
  const help = spawnSync("node", [cli, "--help"], { encoding: "utf-8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: compliance-scanner\.mjs/);

  const dir = mkdtempSync(join(tmpdir(), "mc-scan-cli-"));
  try {
    const clean = join(dir, "clean.md");
    writeFileSync(clean, "# 正常方案\n\n2026 年新品推广策略，严禁刷单。\n");
    const rOk = spawnSync("node", [cli, clean, "--placeholders"], { encoding: "utf-8" });
    assert.equal(rOk.status, 0, rOk.stderr);
    assert.match(rOk.stdout, /PASS/);

    const bad = join(dir, "bad.md");
    writeFileSync(bad, "建议安排水军控评压低差评，{当前年份}年上线。\n");
    const rBad = spawnSync("node", [cli, bad, "--placeholders", "--json"], { encoding: "utf-8" });
    assert.equal(rBad.status, 1);
    const parsed = JSON.parse(rBad.stdout);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.compliance.length, 1);
    assert.equal(parsed.placeholders.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
