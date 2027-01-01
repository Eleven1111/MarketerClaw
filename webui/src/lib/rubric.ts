export interface RubricDimension {
  label: string;
  score: number;
}

export interface ReviewRubric {
  verdict: "pass" | "fail" | "revise" | "unknown";
  compliance: string | null;
  weightedTotal: number | null;
  dimensions: RubricDimension[];
  fileName: string | null;
}

/**
 * Parse structured rubric metrics from mc-review markdown output.
 * Returns null if no recognizable rubric fields exist.
 */
export function parseReviewRubric(markdown: string): ReviewRubric | null {
  const verdicts = Array.from(markdown.matchAll(/^[ \t]*verdict:[ \t]*(.*)$/gim));
  const verdict = verdicts.length === 1 ? verdicts[0][1].trim().toLowerCase() : "unknown";
  const totalMatch =
    markdown.match(/加权总分[^\d\n]*(\d{1,3})/) ??
    markdown.match(/total:\s*(\d{1,3})/i);
  const complianceMatch =
    markdown.match(/合规:\s*(pass|fail|通过|不通过)/i) ??
    markdown.match(/\|\s*合规\s*\|[^|]+\|\s*\*?\*?(pass|fail|通过|不通过)\*?\*?\s*\|/i);
  const fileMatch = markdown.match(/-\s*file:\s*([^\n]+)/);

  const dimSpecs: { label: string; regex: RegExp }[] = [
    { label: "品牌一致性", regex: /品牌一致性[^\d\n]*(\d{1,3})/ },
    { label: "原创性", regex: /原创性[^\d\n]*(\d{1,3})/ },
    { label: "转化杀伤力", regex: /转化杀伤力[^\d\n]*(\d{1,3})/ },
  ];

  const dimensions: RubricDimension[] = [];
  for (const spec of dimSpecs) {
    const m = markdown.match(spec.regex);
    if (m) {
      const score = Number.parseInt(m[1], 10);
      if (!Number.isNaN(score) && score >= 0 && score <= 100) {
        dimensions.push({ label: spec.label, score });
      }
    }
  }

  if (!verdicts.length && !complianceMatch && !totalMatch && dimensions.length === 0) {
    return null;
  }

  const weightedTotal = totalMatch ? Number.parseInt(totalMatch[1], 10) : null;

  return {
    verdict: verdict === "pass" || verdict === "fail" || verdict === "revise" ? verdict : "unknown",
    compliance: complianceMatch ? complianceMatch[1].toLowerCase() : null,
    weightedTotal:
      weightedTotal !== null && !Number.isNaN(weightedTotal)
        ? weightedTotal
        : null,
    dimensions,
    fileName: fileMatch ? fileMatch[1].trim() : null,
  };
}

export interface TocHeading {
  id: string;
  level: number;
  text: string;
}

export function extractHeadings(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const lines = markdown.split("\n");
  let inCodeBlock = false;
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;
    const match = line.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (match) {
      const text = match[2].replace(/[*_`~]/g, "").trim();
      const id = text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .replace(/\s+/g, "-");
      headings.push({ id, level: match[1].length, text });
    }
  }
  return headings;
}

export function documentMetrics(content: string): {
  chars: number;
  readMinutes: number;
} {
  const cleaned = content.replace(/[#*_`>|[\]()-]/g, "").trim();
  const chars = cleaned.length;
  const readMinutes = Math.max(1, Math.ceil(chars / 450));
  return { chars, readMinutes };
}
