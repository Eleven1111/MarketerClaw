import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { checkDeliverable, formatReport } from "../scripts/check-deliverable.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "scripts", "check-deliverable.mjs");

test("blocks leaked {当前年份} placeholder with non-zero CLI exit code", () => {
  const dir = mkdtempSync(join(tmpdir(), "mc-deliv-"));
  try {
    const file = join(dir, "copy.md");
    writeFileSync(file, "# 传播文案\n\n{当前年份}年春季新品上市。\n");
    const r = spawnSync("node", [CLI, file], { encoding: "utf-8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr + r.stdout, /BLOCKED/);
    assert.match(r.stderr + r.stdout, /\{当前年份\}/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("blocks black-hat compliance violations in deliverables but exempts review.md audit quotes", () => {
  const bad = checkDeliverable("运营策略：建议安排水军控评压低差评。\n", "community.md");
  assert.equal(bad.ok, false);
  assert.equal(bad.blockers[0].type, "compliance");

  const reviewQuote = checkDeliverable("| 违规项 | 建议安排水军控评 | 严重违规 |\n", "review.md");
  assert.equal(reviewQuote.ok, true);
});

test("passes clean copy deliverable with zero blockers and emits contrast warning for low-contrast poster", () => {
  const clean = checkDeliverable("# 品牌文案\n\n2026 年 11 月实测数据：3000 名复购用户选择无糖冷萃。\n", "copy.md");
  assert.equal(clean.ok, true);
  assert.equal(clean.blockers.length, 0);

  const lowPoster = checkDeliverable(
    "<html><style>body{background-color:#F5F5F5;color:#CCCCCC;}</style><body><h1>Hello</h1></body></html>",
    "poster.html"
  );
  assert.equal(lowPoster.ok, true);
  assert.equal(lowPoster.warnings.contrast.length, 1);
  assert.match(formatReport(lowPoster), /\[contrast\]/);
});

test("CLI --as flag works regardless of argument order", () => {
  const dir = mkdtempSync(join(tmpdir(), "mc-deliv-as-"));
  try {
    const file = join(dir, "tmp-out.txt");
    writeFileSync(file, "背景色：#EEEEEE\n主文字色：#CCCCCC\n");
    const r = spawnSync("node", [CLI, "--as", "poster.md", file, "--json"], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.equal(parsed.warnings.contrast.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI --json returns structured verdict for a clean file", () => {
  const dir = mkdtempSync(join(tmpdir(), "mc-deliv-json-"));
  try {
    const file = join(dir, "brand.md");
    writeFileSync(file, "# 品牌定位\n\n面向敏感肌人群的无香精舒缓面霜。\n");
    const r = spawnSync("node", [CLI, file, "--json"], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.blockers, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ICE tables on scored outputs enforce factor bounds, descending products and inference confidence caps", () => {
  const rows = ["| 行动 | Impact | Confidence | Ease | ICE |", "|---|---|---|---|---|"];
  const good = rows.concat("| A | 6 | 5 | 4 | 120 |", "| B [推断] | 4 | 5 | 4 | 80 |").join("\n");
  assert.deepEqual(checkDeliverable(good, "seo.md").warnings.ice, []);
  const bad = rows.concat("| A | 6 | 5 | 4 | 100 |", "| B [推断] | 7 | 6 | 4 | 168 |", "| C | 11 | 2 | 1 | 22 |").join("\n");
  assert.equal(checkDeliverable(bad, "analytics.md").warnings.ice.length, 4);
  assert.equal(checkDeliverable(bad, "brand.md").warnings.ice.length, 0);
});

test("empty artifacts fail even without a placeholder or compliance violation", () => {
  assert.equal(checkDeliverable("  \n", "copy.md").blockers[0].type, "empty");
});

test("publishable copy flags an internal handoff footer, while brand reports may include it", () => {
  const card = "━━━━━━━\n✅ mc-copy · 文案完成\n━━━━━━━\n📁 文件　campaigns/demo/copy.md\n━━━━━━━";
  const copy = "# 通勤杯\n\n核对杯架尺寸后选购。\n\n" + card;
  const result = checkDeliverable(copy, "copy.md");
  assert.equal(result.ok, true);
  assert.equal(result.warnings.handoff.length, 1);
  assert.match(formatReport(result), /\[handoff\]/);
  assert.deepEqual(checkDeliverable(copy, "brand.md").warnings.handoff, []);
  assert.deepEqual(checkDeliverable("━━━━━━━\n规格与价格\n━━━━━━━", "copy.md").warnings.handoff, []);
});

test("ICE rejects missing score columns and distinguishes measured rows in an inferred table", () => {
  const check = text => checkDeliverable(text, "analytics.md").warnings.ice.map(w => w.detail);
  assert.match(check("| action | I | C | E |\n| a | 2 | 3 | 4 |").join(" "), /column/);
  const table = "行业基线假设\n| action | I | C | E | ICE |\n";
  assert.deepEqual(check(table + "| A [实测·订单台账] | 2 | 8 | 4 | 64 |"), []);
  assert.match(check(table + "| B | 2 | 4 | 4 | 32 |").join(" "), /assumption/);
});
