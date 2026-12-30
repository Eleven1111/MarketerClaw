import { visibleProse } from "../../../scripts/lib.mjs";

// Ranking helps the writer find claims. Only finishDelivery can check an action.
const topics = {
  "market-entry": /市场进入|入市|进军|出海|进入.{0,15}市场|market[- ]entry/i,
  budget: /预算|投放|买量|扩量|加投|增量订单|新增成本|净贡献|budget|spend/i,
  pricing: /价格|定价|售价|报价|pricing|price/i,
  ranking: /采购|进货|选品|排名|上架|ranking|first[- ]batch/i,
  "traffic-forecast": /流量|访问量|访客|traffic|visits/i,
};

// Never include local locators in an otherwise public summary or brief.
export function hideLocalPaths(text: string) {
  // Consume public URLs before matching local path segments. A local folder may contain spaces.
  const paths = /https?:\/\/[^\s，。；、）)\]]+|(?:file:\/\/|[a-z]:[\\/]|\\\\|~\/|\.{1,2}\/|\/(?:Users|home|private|tmp|var|Volumes|mnt|opt|srv|root|data)\/|(?:campaigns|research|memory|\.drafts)\/|(?<![\p{L}\d])\/(?=[^\s/，。；、]+\/))[^\r\n，。；、）)\]"'<>]+/giu;
  return text.replace(paths, value => /^https?:/i.test(value) ? value : "[本地路径已隐藏]");
}

export function claimSummary(text: string, prompt: string, current: string, limit: number) {
  const claims = JSON.parse(text)?.claims;
  if (!Array.isArray(claims)) throw new Error("研究台账缺少论断列表，请先在本地核验。");
  const intent = visibleProse(prompt);
  const document = visibleProse(current);
  const ids = (value: string) => value.match(/(?<![\w-])E\d+(?![\w-])/g) ?? [];
  const requested = new Set(ids(intent));
  const cited = new Set([...requested, ...ids(document)]);
  const uses = (value: string) => new Set(Object.entries(topics).filter(([, pattern]) => pattern.test(value)).map(([use]) => use));
  const requestedUses = uses(intent);
  const documentUses = uses(document);
  const groups: number[][] = [[], [], [], [], [], []];
  for (const [index, claim] of claims.entries()) {
    const { id, use } = claim ?? {};
    const priority = requested.has(id) ? 0 : cited.has(id) && requestedUses.has(use) ? 1
      : cited.has(id) ? 2 : requestedUses.has(use) ? 3 : documentUses.has(use) ? 4 : 5;
    groups[priority].push(index);
  }
  const picked: string[] = [];
  let size = 2; // JSON array brackets
  for (const group of groups) {
    for (const index of group) {
      // A nested value in an allowed field could contain private data. Only send scalar fields.
      const { id, grade, use = "directional", statement, counter } = claims[index] ?? {};
      if (typeof id !== "string" || !/^E\d+$/.test(id) || typeof grade !== "string" || !/^[ABCDE]$/.test(grade)
        || typeof use !== "string" || (use !== "directional" && !Object.hasOwn(topics, use))
        || typeof statement !== "string" || !statement.trim() || typeof counter !== "string" || !counter.trim()
        || size + statement.length + counter.length > limit) continue;
      const row = JSON.stringify({ id, grade, use, statement: hideLocalPaths(statement), counter: hideLocalPaths(counter) });
      const added = row.length + Number(picked.length > 0);
      if (size + added > limit) continue;
      picked.push(row);
      cited.delete(id);
      size += added;
    }
  }
  const json = "[" + picked.join(",") + "]";
  const omitted = claims.length - picked.length;
  const missing = Array.from(cited).slice(0, 12).join("、");
  const warning = omitted || missing
    ? `[论断未完整载入，省略 ${omitted} 条。${missing ? "未载入的引用包括 " + missing + "。" : ""}缺少原文或反证时暂缓采用，请在本地核验。]`
    : "";
  return { json, warning };
}
