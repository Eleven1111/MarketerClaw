import { lstatSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

// Availability is a legitimate measurement of installed tools, but cannot
// support a business KPI. Inspect only an explicit measured-source tag.
const BUSINESS_METRIC = /销量|月销|销售额|营收|营业额|市场规模|增速|客单价|复购|转化|留存|流失|利润|毛利|获客|互动率|点击率|曝光量|搜索量|\b(?:GMV|CAGR|ROAS|CAC|CPA|CTR|CVR|AOV|LTV|revenue|sales|conversion)\b/i;
const DISCOVERY_SOURCES = [
  /^(?:node\s+)?(?:[\w./-]+\/)?detect-tools(?:\.mjs)?(?:\s+--[\w-]+(?:[ =][\w-]+)?)*$/i,
  /^(?:which|command\s+-v)\s+[\w.-]+$/i,
  /^(?:工具探测|工具可用性|能力探测)$/,
];

export function detectorOnlySource(line) {
  for (const claim of line.split(/[。；;]/)) {
    if (!BUSINESS_METRIC.test(claim)) continue;
    for (const match of claim.matchAll(/\[实测·([^\]\n]+)\]/g)) {
      const source = match[1].trim().replace(/^`([^`]+)`$/, "$1");
      if (DISCOVERY_SOURCES.some(pattern => pattern.test(source))) return true;
    }
  }
  return false;
}

// Match a sibling file only. A digest authenticates bytes, not a business claim.
// Cap total reads per report, including documents submitted via the workbench.
export function checkMeasuredSources(content, directory) {
  const warnings = [];
  const hashes = new Map();
  let remaining = 32 * 1024 * 1024;
  let matched = 0;
  function digest(name) {
    if (!directory || hashes.size >= 64 && !hashes.has(name)) return null;
    if (hashes.has(name)) return hashes.get(name);
    hashes.set(name, null);
    const file = join(directory, name);
    try {
      const info = lstatSync(file);
      if (!info.isFile() || !info.size || info.size > remaining) return null;
      remaining -= info.size;
      hashes.set(name, createHash("sha256").update(readFileSync(file)).digest("hex"));
    } catch { /* Missing or unreadable evidence stays unverified. */ }
    return hashes.get(name);
  }

  let inFence = false;
  for (const [index, line] of content.split("\n").entries()) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || /^\s*>/.test(line)) continue;
    for (const [tag] of line.matchAll(/\[实测(?:·[^\]\n]*)?\]/g)) {
      const ref = tag.match(/^\[实测·([^./\\:#\s][^/\\:#]*)#sha256:([a-f0-9]{64})\]$/i);
      if (ref && digest(ref[1]) === ref[2].toLowerCase()) matched++;
      else warnings.push({ line: index + 1, message: "用户提供，未核验。请用 [实测·文件名#sha256:摘要] 关联同目录原始文件。" });
    }
  }
  return { warnings, matched };
}
