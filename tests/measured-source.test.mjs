import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDeliverable } from "../scripts/check-deliverable.mjs";
import { checkCitations, formatWarnings } from "../scripts/check-citations.mjs";

test("discovery commands cannot substantiate measured business figures", () => {
  for (const source of [
    "detect-tools", "scripts/detect-tools.mjs", "node scripts/detect-tools.mjs --skill mc-monitor",
    "which defuddle", "command -v agent-reach", "工具探测",
  ]) {
    const warnings = checkCitations(`月销 3 万单 [实测·${source}]`);
    assert.equal(warnings.length, 1, source);
    assert.match(formatWarnings(warnings), /探测|discovery|availability/i, source);
  }
  assert.equal(checkCitations("2026-11-30 月销 3 万单 [实测·detect-tools]").length, 1);
  assert.deepEqual(checkCitations("2026-11-30"), []);
});

test("an observed source, inferred estimate, and an actual tool-availability measurement remain valid", () => {
  for (const text of [
    "月销 3 万单 [实测·店铺后台导出]",
    "月销 3 万单 [实测·CRM]；工具可用率 50% [实测·detect-tools]",
    "转化率 20% [实测·CRM]；采集前运行 detect-tools.mjs。",
    "月销 3 万单 [推断，仍需运行实际采集工具]",
    "外部工具可用率为 50% [实测·detect-tools.mjs]",
    "月销 3 万单 [实测·CRM / detect-tools 联合报告]",
    "> 示例：月销 3 万单 [实测·detect-tools]",
    "```\n月销 3 万单 [实测·detect-tools]\n```",
  ]) assert.deepEqual(checkCitations(text), [], text);
});

test("normal delivery exposes discovery-only sourcing as an advisory finding", () => {
  const result = checkDeliverable("转化率 30% [实测·detect-tools]", "research.md");
  assert.equal(result.ok, true);
  assert.equal(result.warnings.citations.length, 1);
  assert.ok(result.warningCount >= 1);
});
