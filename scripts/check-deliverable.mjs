#!/usr/bin/env node
/**
 * check-deliverable.mjs — Post-write deliverable quality & compliance gate.
 *
 * Replaces the legacy /tmp Heredoc + finalize.mjs ceremony. Agents write
 * deliverables directly to `campaigns/{slug}/{file}` with their native Write
 * tool, then run this script to verify before presenting to the user.
 *
 * Hard blockers (exit 1 — fix before delivering):
 *   1. Unresolved template placeholders (e.g. `{当前年份}`, `{品牌名}`)
 *   2. Un-negated compliance / black-hat / dark-pattern violations
 *
 * Soft warnings (exit 0 unless --strict):
 *   3. Hard numbers without source/confidence tags (check-citations.mjs)
 *   4. AI-slop filler phrases in copy outputs (check-banned-phrases.mjs)
 *   5. Missing required sections in brief.md / strategy.md (check-required-fields.mjs)
 *   6. Low WCAG contrast (<4.5:1) in poster.md / poster.html
 *
 * Usage:
 *   node scripts/check-deliverable.mjs <path-to-file> [--as <filename>] [--strict] [--json]
 *
 * Zero external dependencies (Node built-in only).
 */

import { readFileSync, existsSync } from "fs";
import { basename } from "path";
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

export function checkDeliverable(content, filePath = "output.md") {
  const name = basename(String(filePath));
  const isReviewDoc = name === "review.md";
  const isPosterDoc = /^poster.*\.(?:md|html)$/i.test(name);

  const placeholders = scanPlaceholders(content);
  // mc-review legitimately quotes violations in findings tables; skip black-hat
  // self-blocking on review.md while still enforcing placeholder checks.
  const compliance = isReviewDoc ? [] : scanCompliance(content);
  const citations = isPosterDoc && name.endsWith(".html") ? [] : checkCitations(content);
  const phrases = isCopyFile(filePath) ? checkBannedPhrases(content) : [];
  const missingFields = checkRequiredFields(content, filePath);
  const contrast = isPosterDoc ? checkPosterContrast(content) : { checked: false, warnings: [] };
  const card = extractDeliveryCard(content);

  const blockers = [
    ...placeholders.map((p) => ({ type: "placeholder", line: p.line, detail: `${p.token} — ${p.why}` })),
    ...compliance.map((c) => ({ type: "compliance", line: c.line, detail: `${c.snippet} — ${c.why}` })),
  ];

  const warnings = {
    citations,
    phrases,
    missingFields,
    contrast: contrast.warnings,
  };
  const warningCount =
    citations.length + phrases.length + missingFields.length + contrast.warnings.length;

  return {
    ok: blockers.length === 0,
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
      lines.push(`  [${b.type}] L${b.line}: ${b.detail}`);
    }
  }
  const cWarn = formatCitationWarnings(result.warnings.citations, `${result.file}: `);
  if (cWarn) lines.push(cWarn.trimEnd());
  const pWarn = formatPhraseWarnings(result.warnings.phrases, `${result.file}: `);
  if (pWarn) lines.push(pWarn.trimEnd());
  const fWarn = formatFieldWarnings(result.warnings.missingFields, `${result.file}: `);
  if (fWarn) lines.push(fWarn.trimEnd());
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  let file = null;
  let asName = null;
  let strict = false;
  let asJson = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--as") {
      asName = args[++i] ?? null;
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
  const result = checkDeliverable(content, asName);

  if (asJson) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } else {
    process.stdout.write(formatReport(result));
  }

  const failed = !result.ok || (strict && result.warningCount > 0);
  process.exit(failed ? 1 : 0);
}
