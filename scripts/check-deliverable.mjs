#!/usr/bin/env node
/**
 * Check a written campaign artifact. Hard failures exit 1. --strict also fails on warnings.
 * Usage: node check-deliverable.mjs <file> [--as <filename>] [--mode <mode>] [--strict] [--json]
 */

import { isMain } from "./is-main.mjs";
import { readFileSync, existsSync } from "fs";
import { ownerFor, SKILLS } from "./skill-registry.mjs";
import { checkSkillRequirements, draftMode, requirementsFor } from "./skill-requirements.mjs";
import { checkIce } from "./check-ice.mjs";
import { basename, dirname } from "path";
import { researchCheck } from "./research-gate.mjs";
import {
  scanCompliance,
  scanPlaceholders,
  checkPosterContrast,
} from "./compliance-scanner.mjs";
import { checkCitations, formatWarnings as formatCitationWarnings } from "./check-citations.mjs";
import {
  checkBannedPhrases,
  isCopyFile,
  formatWarnings as formatPhraseWarnings,
} from "./check-banned-phrases.mjs";
import {
  checkRequiredFields,
  formatWarnings as formatFieldWarnings,
} from "./check-required-fields.mjs";
import { extractDeliveryCard } from "./delivery-card.mjs";

export function checkDeliverable(content, filePath = "output.md", { mode, directory = dirname(filePath) } = {}) {
  const name = basename(String(filePath));
  const nestedContent = /(?:^|[\\/])content[\\/][^\\/]+$/.test(filePath);
  const owner = nestedContent ? "mc-content" : ownerFor(name);
  const isReviewDoc = owner === "mc-review";
  const isPosterDoc = /^poster.*\.(?:md|html)$/i.test(name);

  // Preserve a workbench selection when a marked file is finalized via CLI.
  if (!nestedContent && !mode) {
    const marked = content.match(/^<!-- marketerclaw-mode: (landing|alternatives|video-research) -->\r?\n/)?.[1];
    if ((name === "dtc.md" && marked === "landing") || (name === "seo.md" && marked === "alternatives") ||
        (name === "aigc.md" && marked === "video-research")) mode = marked;
  }
  const placeholders = scanPlaceholders(content);
  // mc-review legitimately quotes violations in findings tables; skip black-hat
  // self-blocking on review.md while still enforcing placeholder checks.
  const compliance = isReviewDoc ? [] : scanCompliance(content);
  const citedContent = name === "research.md" && mode ? content.replace(/\[E(\d+)\]/g, "[$1]") : content;
  const citations = isPosterDoc && name.endsWith(".html") ? [] : checkCitations(citedContent);
  const phrases = isCopyFile(filePath) ? checkBannedPhrases(content) : [];
  const missingFields = nestedContent ? [] : checkRequiredFields(content, filePath);
  const inferredMode = !mode && !nestedContent ? draftMode(content, owner, name) : undefined;
  const selectedMode = mode ?? inferredMode ?? (name === "channel.md" && !nestedContent ? "channel" : undefined);
  const modeFields = checkSkillRequirements(content, owner, selectedMode, directory);
  const expectedFile = selectedMode && requirementsFor(owner)[selectedMode].labeledFile;
  if (expectedFile && expectedFile !== name) modeFields.push({ field: "应写入 " + expectedFile, source: selectedMode });
  if (!mode) missingFields.push(...modeFields);
  const ice = SKILLS[owner]?.ice ? checkIce(content) : [];
  const contrast = isPosterDoc ? checkPosterContrast(content) : { checked: false, warnings: [] };
  const card = extractDeliveryCard(content);
  const research = researchCheck(content, nestedContent ? filePath : name, mode, directory);

  const blockers = [
    ...(!nestedContent && name === "strategy.md" ? missingFields.map(({ field }) =>
      ({ type: "strategy-field", detail: "策略缺少实质内容：" + field })) : []),
    ...research.blockers,
    ...(!content.trim() ? [{ type: "empty", detail: "Deliverable has no content" }] : []),
    ...(mode ? modeFields.map(({ field, source }) => ({ type: "mode-field", detail: `${source}: ${field}` })) : []),
    ...placeholders.map((p) => ({ type: "placeholder", line: p.line, detail: `${p.token} — ${p.why}` })),
    ...compliance.map((c) => ({ type: "compliance", line: c.line, detail: `${c.snippet} — ${c.why}` })),
  ];

  const handoff = owner === "mc-copy" && /^✅\s*mc-[\w-]+/m.test(card ?? "")
    ? ["可发布的文案包含内部交付卡。交付卡可由 --finish 单独返回。"]
    : [];
  const warnings = {
    handoff,
    citations,
    ice,
    phrases,
    missingFields,
    research: research.warnings,
    decision: research.decision?.issues ?? [],
    contrast: contrast.warnings,
  };
  const warningCount = Object.values(warnings).reduce((count, group) => count + group.length, 0);

  return {
    ok: blockers.length === 0,
    ...(research.decision && { decision: research.decision }),
    file: filePath,
    blockers,
    warnings,
    warningCount,
    contrast: contrast.checked ? { bg: contrast.bg, fg: contrast.fg, ratio: contrast.ratio } : null,
    hasDeliveryCard: Boolean(card),
  };
}

export function formatReport(result) {
  const lines = [];
  if (result.blockers.length > 0) {
    lines.push(`[check-deliverable] ✖ BLOCKED (${result.blockers.length} hard issue(s)) in ${result.file}:`);
    for (const b of result.blockers) {
      lines.push(`  [${b.type}] ${b.line ? "L" + b.line + ": " : ""}${b.detail}`);
    }
  }
  const cWarn = formatCitationWarnings(result.warnings.citations, `${result.file}: `);
  if (cWarn) lines.push(cWarn.trimEnd());
  const pWarn = formatPhraseWarnings(result.warnings.phrases, `${result.file}: `);
  if (pWarn) lines.push(pWarn.trimEnd());
  const fWarn = formatFieldWarnings(result.warnings.missingFields, `${result.file}: `);
  if (fWarn) lines.push(fWarn.trimEnd());
  for (const detail of result.warnings.handoff) lines.push(`[handoff] ⚠ ${result.file}: ${detail}`);
  for (const w of result.warnings.ice) lines.push(`[ice] ⚠ L${w.line}: ${w.detail}`);
  for (const w of result.warnings.research ?? []) lines.push(`[research] ⚠ L${w.line}: ${w.detail}`);
  for (const issue of result.warnings.decision ?? []) lines.push("[决策复核] 暂缓采用 · " + issue);
  for (const w of result.warnings.contrast) {
    lines.push(`[contrast] ⚠ ${result.file}: ${w.hint}`);
  }
  if (result.ok && result.warningCount === 0) {
    lines.push(`[check-deliverable] ✓ PASS ${result.file}`);
  } else if (result.ok) {
    lines.push(`[check-deliverable] ✓ PASS (with ${result.warningCount} warning(s)) ${result.file}`);
  }
  return lines.join("\n") + "\n";
}

// ── CLI ───────────────────────────────────────────────────────────────────────

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  let mode;
  let file = null;
  let asName = null;
  let strict = false;
  let asJson = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--as") {
      asName = args[++i] ?? null;
    } else if (a === "--mode") {
      mode = args[++i];
      if (!mode || mode.startsWith("--")) {
        console.error("--mode requires a mode name");
        process.exit(1);
      }
    } else if (a === "--strict") {
      strict = true;
    } else if (a === "--json") {
      asJson = true;
    } else if (!a.startsWith("--") && file === null) {
      file = a;
    }
  }
  if (!asName) asName = file;

  if (!file) {
    process.stderr.write(
      "Usage: check-deliverable.mjs <file> [--as <filename>] [--strict] [--json]\n"
    );
    process.exit(1);
  }
  if (!existsSync(file)) {
    process.stderr.write(`[check-deliverable] File not found: ${file}\n`);
    process.exit(1);
  }

  const content = readFileSync(file, "utf-8");
  let result;
  try {
    result = checkDeliverable(content, asName, { mode, directory: dirname(file) });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  if (asJson) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } else {
    process.stdout.write(formatReport(result));
  }

  const failed = !result.ok || (strict && result.warningCount > 0);
  process.exit(failed ? 1 : 0);
}
