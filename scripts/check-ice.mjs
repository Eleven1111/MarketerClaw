// Validate numeric ICE tables when the deliverable exposes individual factors.
export const ICE_POLICY = { min: 1, max: 10, inferredConfidenceMax: 5, order: "descending", total: "Impact × Confidence × Ease" };

const HEADERS = [
  /^(?:impact|i|影响力?|影响程度)$/i,
  /^(?:confidence|c|置信度?|信心)$/i,
  /^(?:ease|e|容易度?|易行性|易实施性)$/i,
];
const TOTAL = /^(?:ice(?:[（(]?总?分[）)]?)?|总分)$/i;

export function checkIce(content) {
  const warnings = [];
  const inferred = /未检索实时数据|行业基线假设/.test(content);
  let columns;
  let total;
  let previous;
  let inFence = false;
  for (const [index, row] of content.split("\n").entries()) {
    if (/^\s*(?:```|~~~)/.test(row)) inFence = !inFence;
    if (inFence || !row.trim().startsWith("|")) {
      columns = null;
      continue;
    }
    const cells = row.trim().replace(/^\||\|$/g, "").split("|").map(s => s.trim().replace(/\*\*/g, ""));
    if (cells.every(s => /^:?-+:?$/.test(s))) continue;
    const header = HEADERS.map(re => cells.findIndex(s => re.test(s)));
    if (header.every(n => n >= 0)) {
      columns = header;
      total = cells.findIndex(s => TOTAL.test(s));
      if (total < 0) warnings.push({ line: index + 1, detail: "Missing ICE total column" });
      previous = Infinity;
      continue;
    }
    if (!columns) continue;
    const [i, c, e] = columns.map(n => Number(cells[n]));
    const warn = detail => warnings.push({ line: index + 1, detail });
    if (![i, c, e].every(n => Number.isFinite(n) && n >= ICE_POLICY.min && n <= ICE_POLICY.max)) {
      warn("ICE factors must be numbers in [1, 10]");
      continue;
    }
    const score = i * c * e;
    const reported = Number(cells[total]);
    if (total >= 0 && (!Number.isFinite(reported) || Math.abs(reported - score) > 1e-8)) {
      warn(`ICE total must equal ${score}`);
    }
    if (score > previous) warn("ICE totals must be descending");
    const explicitInference = /\[推断|基于经验判断/.test(row);
    const rowIsInferred = explicitInference || (inferred && !/\[(?:实测|估算)·[^\]\s][^\]]*\]/.test(row));
    if (rowIsInferred && !explicitInference) warn("Mark this assumption in the recommendation row");
    if (rowIsInferred && c > ICE_POLICY.inferredConfidenceMax) {
      warn("ICE confidence exceeds 5 for an assumption");
    }
    previous = score;
  }
  return warnings;
}
