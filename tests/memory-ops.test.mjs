import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { inspectBrandMemory, initMemoryFiles } from "../scripts/memory-ops.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "scripts", "memory-ops.mjs");
const SEED = readFileSync(join(ROOT, "memory", "brand-memory.seed.md"), "utf-8");

test("brand-memory.seed.md passes inspectBrandMemory cleanly within resident line budget", () => {
  const res = inspectBrandMemory(SEED);
  assert.equal(res.ok, true, res.errors.join("; "));
  assert.equal(res.hasMarker, true);
  assert.equal(res.overBudget, false);
  assert.ok(res.residentLines <= 100);
});

test("inspectBrandMemory rejects missing ARCHIVE BELOW marker, missing sections, and >100 resident lines", () => {
  const noMarker = inspectBrandMemory("# Brand Memory\n\n## 品牌定位\n- foo\n");
  assert.equal(noMarker.ok, false);
  assert.ok(noMarker.errors.some((e) => /ARCHIVE BELOW/.test(e)));

  const bloated =
    SEED.replace(
      "<!-- ARCHIVE BELOW",
      `${Array.from({ length: 95 }, (_, i) => `- 洞察 ${i}`).join("\n")}\n<!-- ARCHIVE BELOW`
    );
  const res = inspectBrandMemory(bloated);
  assert.equal(res.ok, false);
  assert.equal(res.overBudget, true);
  assert.ok(res.residentLines > 100);
});

test("initMemoryFiles creates both files from seeds and never overwrites existing files", () => {
  const ws = mkdtempSync(join(tmpdir(), "mc-mem-"));
  try {
    const first = initMemoryFiles({ workspace: ws });
    assert.equal(first.created.length, 2);
    assert.equal(first.skipped.length, 0);
    const brandPath = join(ws, "memory", "brand-memory.md");
    assert.ok(existsSync(brandPath));

    writeFileSync(brandPath, "CUSTOM USER MEMORY", "utf-8");
    const second = initMemoryFiles({ workspace: ws });
    assert.equal(second.created.length, 0);
    assert.equal(second.skipped.length, 2);
    assert.equal(readFileSync(brandPath, "utf-8"), "CUSTOM USER MEMORY");
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("CLI check exits 0 on valid seed and 1 on invalid memory file", () => {
  const ok = spawnSync("node", [CLI, "check", join(ROOT, "memory", "brand-memory.seed.md")], {
    encoding: "utf-8",
  });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).ok, true);

  const ws = mkdtempSync(join(tmpdir(), "mc-mem-cli-"));
  try {
    const broken = join(ws, "broken.md");
    writeFileSync(broken, "# Broken\n", "utf-8");
    const bad = spawnSync("node", [CLI, "check", broken], { encoding: "utf-8" });
    assert.equal(bad.status, 1);
    assert.equal(JSON.parse(bad.stdout).ok, false);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});

test("memory writer checks reject a changed resident section and protect the archive boundary", async () => {
  const { checkMemoryEdit } = await import("../scripts/memory-ops.mjs");
  const brand = SEED.replace("## 品牌定位\n", "## 品牌定位\n已更新\n");
  assert.deepEqual(checkMemoryEdit(SEED, brand, "mc-brand"), []);
  assert.ok(checkMemoryEdit(SEED, brand, "mc-insight").some(s => s.includes("cannot modify")));
  const moved = SEED.replace(/^(<!-- ARCHIVE BELOW.*)\n/m, "").replace("## 诊断记录", "<!-- ARCHIVE BELOW -->\n## 诊断记录");
  assert.equal(inspectBrandMemory(moved).ok, false);
  assert.equal(inspectBrandMemory(SEED + "\n## 待验证洞察\n").ok, false);
});

test("new verified insights carry their campaign and evidence even for administrative writes", async () => {
  const { checkMemoryEdit } = await import("../scripts/memory-ops.mjs");
  const insert = entry => SEED.replace("## 已验证的核心洞察\n", "## 已验证的核心洞察\n" + entry + "\n");
  assert.deepEqual(checkMemoryEdit(SEED, insert("- 购买意向更强 — 验证于 demo，证据：12 次咨询"), "mc-report"), []);
  assert.ok(checkMemoryEdit(SEED, insert("- 大家都喜欢新品"), "mc-memory").some(e => e.includes("lacks campaign")));
});

const memoryCli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
test("legacy preview migrates known headings, keeps exact records and never overwrites input", t => {
  const ws = mkdtempSync(join(tmpdir(), "mc-migrate-"));
  t.after(() => rmSync(ws, {force:true, recursive:true}));
  const old = join(ws, "old.md"), migrated = join(ws, "new.md");
  const source = ["# Memory", "## 品牌核心", "  retain me  ", "## 品牌声音", "- 声音", "## 已验证洞察",
    "- 有真实数据 — 验证于 april，证据：9 笔", "  来源明细保留", "- 似乎正确", "- 临时 — 验证于 april",
    "## 踩过的雷", "- 容易误读", "  第二行保留  ", "## Campaign 历史", "| april | 2026-04 |"].join("\r\n") + "\r\n";
  writeFileSync(old, source);
  const preview = memoryCli("migrate", old);
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(readFileSync(old, "utf8"), source);
  assert.match(preview.stdout, /## 品牌定位\r\n  retain me  /);
  assert.match(preview.stdout, /## 已验证的核心洞察\r\n- 有真实数据[^\r]+\r\n  来源明细保留/);
  assert.match(preview.stdout, /## 待验证洞察[^#]+似乎正确[^#]+临时[^#]+风险预警：容易误读\r\n  第二行保留  /);
  assert.equal(inspectBrandMemory(preview.stdout).ok, true);
  assert.equal(memoryCli("migrate", old, "--out", old).status, 1);
  assert.equal(memoryCli("migrate", old, "--out", migrated).status, 0);
  assert.equal(memoryCli("migrate", migrated).stdout, preview.stdout);
  writeFileSync(old, source + "## 未知旧节\r\n保留我的记录\r\n");
  const unknown = memoryCli("migrate", old, "--out", join(ws, "bad.md"));
  assert.notEqual(unknown.status, 0);
  assert.ok(!existsSync(join(ws, "bad.md")));
});

test("memory previews link pending evidence, date replacements and archive original multi-line records", t => {
  const ws = mkdtempSync(join(tmpdir(), "mc-history-"));
  t.after(() => rmSync(ws, {force:true, recursive:true}));
  const path = join(ws, "memory.md");
  const content = SEED.replace("## 待验证洞察\n", "## 待验证洞察\n- 盲测转化更高（待验证，来源：jan，2026-01-03）\n  同期对照组\n");
  writeFileSync(path, content);
  const line = (s, needle) => String(1 + s.split("\n").findIndex(l => l.includes(needle)));
  for (const [outcome, where, detail] of [["verified","验证于","证据"],["refuted","证伪于","实际"]]) {
    const args = ["resolve", path, "--line", line(content, "盲测转化更高"), "--campaign", "spring", "--outcome", outcome, "--evidence", "100 次访问，9 笔订单"];
    const res = memoryCli(...args);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(res.stdout.includes("盲测转化更高 — " + where + " spring，" + detail + "：100 次访问，9 笔订单"));
    assert.ok(res.stdout.includes("同期对照组 ⚠️ 已于 spring " + (outcome === "verified" ? "验证" : "证伪")));
  }
  const brand = content.replace("## 品牌定位\n", "## 品牌定位\n- 旧定位\n  原文有空格  \n");
  writeFileSync(path, brand);
  const replace = memoryCli("supersede", path, "--line", line(brand,"旧定位"), "--date", "2026-12-05", "--entry", "新定位");
  assert.equal(replace.status, 0, replace.stderr);
  assert.match(replace.stdout, /原文有空格  .*已被 2026-12-05 的记录取代/);
  assert.match(replace.stdout, /2026-12-05.*新定位/);
  writeFileSync(path, replace.stdout);
  const archived = memoryCli("archive", path, "--date", "2026-12-06");
  assert.equal(archived.status, 0, archived.stderr);
  const [resident, history] = archived.stdout.split("<!-- ARCHIVE BELOW");
  assert.ok(!resident.includes("旧定位") && resident.includes("新定位"));
  assert.ok(history.includes("## 历史洞察（含已过期）\n"));
  assert.ok(history.includes("- 旧定位\n  原文有空格   ⚠️ 已被 2026-12-05 的记录取代，见下方"));
  assert.ok(archived.stdout.includes("最近压缩：2026-12-06"));
  assert.equal(inspectBrandMemory(archived.stdout).ok, true);
  assert.equal(readFileSync(path, "utf8"), replace.stdout);
});

test("read loads only the requested layer and uses the brand declared in the brief", t => {
  const workspace = mkdtempSync(join(tmpdir(), "mc-memory-layer-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const brief = join(workspace, "brief.md");
  initMemoryFiles({ workspace, brand: "wild-fog" });
  writeFileSync(brief, "---\nbrand: wild-fog\n---\n正文中提及其他品牌。\n");
  const read = (...args) => memoryCli("read", "--workspace", workspace, "--brief", brief, ...args);
  const resident = read();
  assert.equal(resident.status, 0, resident.stderr);
  assert.match(resident.stdout, /## 品牌定位/);
  assert.doesNotMatch(resident.stdout, /## 待验证洞察|ARCHIVE BELOW/);
  const archive = read("--layer", "archive");
  assert.equal(archive.status, 0, archive.stderr);
  assert.match(archive.stdout, /## 待验证洞察/);
  assert.doesNotMatch(archive.stdout, /## 品牌定位/);
  writeFileSync(brief, "---\nbrand: ../outside\n---\n");
  assert.notEqual(read().status, 0);
  assert.throws(() => initMemoryFiles({ workspace, brand: "../outside" }));
});
