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
