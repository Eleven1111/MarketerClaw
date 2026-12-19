import { existsSync } from "node:fs";
import { join } from "node:path";
import { evaluateEvidence } from "./evidence.mjs";
import { visibleProse } from "./lib.mjs";
import { researchStatus, readResearchData, sourceKey } from "./research.mjs";
import { checkCitations } from "./check-citations.mjs";

const consumers = new Set(["insight.md", "compete.md", "monitor.md", "selection.md", "product.md", "strategy.md"]);
const uses = new Set(["directional", "pricing", "ranking", "traffic-forecast", "budget"]);
const hypothesis = /\[(推断|假设)[^\]]*\]/u;

function requireField(ok, message) {
  if (!ok) throw new Error(message);
}

function nonblank(value) {
  return typeof value === "string" && Boolean(value.trim());
}

// Shared ledger. Numeric observations retain the existing evidence.mjs contract.
// A source's independence and what its text actually supports still need review.
export function validateResearchEvidence(sources, evidence) {
  requireField(Array.isArray(sources), "Expected sources.json array");
  const origins = new Map();
  const projected = sources.map(({ id, origin, locator, date, summary }) => {
    requireField(nonblank(summary), id + ": missing source summary");
    requireField(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
      && new Date(date).toISOString().startsWith(date), id + ": invalid source date");
    requireField(nonblank(origin), id + ": missing origin");
    origins.set(id, origin.trim().toLowerCase());
    return { id, origin, locator: sourceKey(locator) };
  });
  const { claims, rows = [], decisions = [], defaultKind } = evidence;
  evaluateEvidence({ sources: projected, rows, decisions, ...(defaultKind !== undefined && { defaultKind }) });
  requireField(Array.isArray(claims) && claims.length, "Missing research claims");
  const byId = new Map();
  const linked = new Set();
  for (const claim of claims) {
    const { id, statement, counter, grade, sources: refs, use = "directional" } = claim;
    requireField(nonblank(id) && /^E\d+$/.test(id) && !byId.has(id), "Invalid or duplicate claim ID: " + id);
    requireField(nonblank(statement) && nonblank(counter), id + ": missing statement or counterevidence");
    requireField(nonblank(grade) && /^[ABCDE]$/.test(grade) && uses.has(use), id + ": invalid grade or decision use");
    requireField(Array.isArray(refs) && new Set(refs).size === refs.length, id + ": invalid source list");
    for (const ref of refs) {
      requireField(origins.has(ref), id + ": unknown source " + ref);
      linked.add(origins.get(ref));
    }
    const count = new Set(refs.map(ref => origins.get(ref))).size;
    requireField(count >= (grade === "B" ? 2 : grade === "E" ? 0 : 1), id + ": insufficient independent origins");
    requireField(use === "directional" || ["A", "B"].includes(grade), id + ": only A/B support " + use);
    byId.set(id, { ...claim, use });
  }
  return { byId, originCount: linked.size };
}

function validateReferences(lines, byId, primary) {
  const referenced = new Set();
  for (const [i, line] of lines.entries()) {
    if (primary && !hypothesis.test(line) && /(?:\d[\d,.]*\s*(?:%|元|亿元|万元)|[¥$€£]\s*\d)/u.test(line)) {
      requireField(/\[E\d+\]/.test(line), "L" + (i + 1) + ": link the figure to a claim");
    }
    for (const [, id] of line.matchAll(/\[(E\d+)\]/g)) {
      const claim = byId.get(id);
      requireField(claim, "Unknown claim " + id);
      requireField(!["D", "E"].includes(claim.grade) || hypothesis.test(line),
        "L" + (i + 1) + ": " + id + " needs [推断] or [假设]");
      referenced.add(id);
    }
  }
  requireField(referenced.size, "Cite at least one claim with [E1] etc.");
  if (!primary) return;
  for (const id of byId.keys()) requireField(referenced.has(id), "Uncited claim: " + id);
  for (const warning of checkCitations(lines.join("\n"))) {
    requireField(!warning.reason && /\[E\d+\]/.test(lines[warning.line - 1]),
      "L" + warning.line + ": " + (warning.reason || "cite a claim or label an assumption"));
  }
}

export function researchBlockers(content, file, mode, directory) {
  const primary = file === "research.md";
  if (!primary && !consumers.has(file)) return [];
  const read = name => readResearchData(directory, name);
  const hasLedger = existsSync(join(directory, "research", "evidence.json"));
  const body = visibleProse(content);
  try {
    if (!hasLedger) {
      // Preserve standalone legacy checks. The campaign CLI always selects a research level.
      if (primary && mode) throw new Error("Missing research/evidence.json. Run research.mjs init first");
      if (["insight.md", "compete.md", "monitor.md"].includes(file) && ["full", "competitor", "assortment"].includes(mode)) {
        requireField(/https?:\/\/\S+|\[实测·[^\]]+\]/.test(body) || (hypothesis.test(body) && /待验证/.test(body)),
          "Provide a source, or mark [推断] and 待验证");
      }
      return [];
    }
    const evidence = read("evidence");
    if (!primary && evidence.claims?.length === 0 && !existsSync(join(directory, "research.md"))) return [];
    const { byId, originCount } = validateResearchEvidence(read("sources"), evidence);
    validateReferences(body.split(/\r?\n/), byId, primary);
    const status = researchStatus(directory);
    const queried = new Set(status.sourceIds);
    for (const claim of byId.values()) {
      for (const ref of claim.sources) requireField(queried.has(ref), "Source not in queries: " + ref);
    }
    for (const row of evidence.rows ?? []) {
      for (const obs of row.observations ?? []) requireField(queried.has(obs.source), "Observation not in queries: " + obs.source);
    }
    if (primary) {
      const level = mode === "full" ? "deep" : mode ?? status.level;
      requireField(status.level === level, "Research level mismatch: " + status.level + " vs " + level);
      requireField(status.action === "stop", "Incomplete research: " + [status.reason, ...status.missing].join(", "));
      const minimum = ["deep", "exhaustive"].includes(level) ? 2 : 1;
      if (originCount < minimum || byId.size < minimum || (status.belowTarget && nonblank(read("queries").stopReason))) {
        requireField(/证据不足/.test(body) && /待验证/.test(body) && [...byId.values()].every(c => c.use === "directional")
          && !(evidence.decisions ?? []).some(d => d.use !== "directional"),
          "Insufficient evidence. State 证据不足 and 待验证 and use directional claims only");
      }
    }
    return [];
  } catch (error) {
    return [{ type: "research", detail: error.message }];
  }
}
