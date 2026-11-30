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
