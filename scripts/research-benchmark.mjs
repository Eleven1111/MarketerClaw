import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomInt } from "node:crypto";
import { sourceKey } from "./research.mjs";
import { isMain } from "./is-main.mjs";

// Count visible links equally for legacy and ledger-based reports. Links are not independent evidence.
export function links(text) {
  const urls = new Set();
  for (const [, raw] of text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
    urls.add(sourceKey(raw));
  }
  return urls;
}
export function compareReports(before, after) {
  const a = links(before), b = links(after);
  const hosts = set => new Set([...set].map(s => new URL(s).hostname)).size;
  const shared = [...b].filter(s => a.has(s)).length;
  return { urls: [a.size, b.size], hosts: [hosts(a),hosts(b)], shared, added: b.size - shared };
}
export function blindText(text) {
  return text.replace(/^# .+$/m, "# 待评报告").replace(/^.*(?:MC Research|Research 2\.0).*$/gim, "")
    .replace(/\b(?:20\d\d[-年] ?\d{1,2}[-月] ?\d{1,2}日?)\b/gu, "采集日");
}
if (isMain(import.meta.url)) {
  const [before, after, dir] = process.argv.slice(2);
  if (!before || !after) throw Error("Usage: research-benchmark.mjs before.md after.md [new-blind-dir]");
  const pair = [before, after].map(file => readFileSync(file, "utf8"));
  if (dir) {
    mkdirSync(dir);
    const flip = randomInt(2);
    for (const [index, label] of ["A","B"].entries()) {
      writeFileSync(join(dir, label + ".md"), blindText(pair[index ^ flip]));
    }
    writeFileSync(join(dir, "key.json"), JSON.stringify({before:flip ? "B" : "A"}));
  }
  console.log(JSON.stringify(compareReports(...pair), null, 2));
}
