import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderManifest } from "../.github/check-skill-manifests.mjs";
import { SKILLS, routeSkill, skillContract } from "../scripts/skill-contract.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("CLAUDE.md and AGENTS.md exist, match identically, and .codex/evals is absent", () => {
  const agents = readFileSync(join(ROOT, "AGENTS.md"), "utf8");
  const claude = readFileSync(join(ROOT, "CLAUDE.md"), "utf8");
  assert.equal(claude, agents);
  assert.ok(agents.includes("--dispatch"));
  assert.ok(agents.includes("--workspace"));
  assert.ok(!existsSync(join(ROOT, ".codex", "evals")), ".codex/evals should not exist in repo");
  assert.ok(!readFileSync(join(ROOT, "README.md"), "utf8").includes(".codex/evals"));
});

test("all 25 SKILL.md files include restored domain methodology and all 31 local references/*.md links resolve", () => {
  const skillIds = Object.keys(SKILLS).sort();
  assert.equal(skillIds.length, 25);

  const allRefs = [];
  for (const id of skillIds) {
    const skillDir = join(ROOT, "skills", id);
    const text = readFileSync(join(skillDir, "SKILL.md"), "utf8").replaceAll("\r\n", "\n");
    const header = renderManifest(id);
    assert.ok(text.startsWith(header + "\n"), `${id} missing canonical manifest header`);
    const body = text.slice(header.length).trim();
    assert.ok(body.split("\n").length >= 8, `${id} should carry concise domain methodology`);

    // Every relative references/*.md link inside SKILL.md must exist on disk
    for (const match of body.matchAll(/((?:\.\.\/mc-[a-z0-9-]+\/)?references\/[a-z0-9-]+\.md)/g)) {
      const refPath = match[1];
      // Optional writing-core protocol belongs to the external installation.
      const line = body.slice(body.lastIndexOf("\n", match.index) + 1, match.index);
      if (refPath === "references/precision-protocol.md" && line.includes("writing-core")) continue;
      const target = resolve(skillDir, refPath);
      assert.ok(existsSync(target), `${id}/SKILL.md points to missing reference: ${refPath}`);
    }

    const refDir = join(skillDir, "references");
    if (existsSync(refDir)) {
      for (const f of readdirSync(refDir).filter(name => name.endsWith(".md")).sort()) {
        allRefs.push(`skills/${id}/references/${f}`);
      }
    }
  }
  assert.equal(allRefs.length, 31, `expected 31 references/*.md, got ${allRefs.length}`);
});

test("expanded natural-language routing hits specialist skills and mc-cmo exposes full 24-skill catalog", () => {
  assert.equal(routeSkill("帮我写一条小红书种草笔记"), "mc-content");
  assert.equal(routeSkill("最近两周转化率突然掉了30%，帮我查查怎么回事"), "mc-diagnose");
  assert.equal(routeSkill("我们想做多品牌隔离架构"), "mc-brand");
  assert.equal(routeSkill("帮我用许舜英的风格写几句文案"), "mc-copy");
  assert.equal(routeSkill("帮我算一下这组 AB 实验数"), "mc-analytics");
  assert.equal(routeSkill("这里有五款候选商品，决定先测哪款"), "mc-selection");

  const cmo = skillContract("mc-cmo");
  assert.equal(Object.keys(cmo.catalog).length, 24);
  assert.deepEqual(cmo.catalog["mc-copy"], ["copy.md"]);
});

test("cross-directory --workspace and MC_WORKSPACE work from an unrelated working directory", t => {
  const ws = mkdtempSync(join(tmpdir(), "mc-ext-ws-"));
  const otherCwd = mkdtempSync(join(tmpdir(), "mc-other-cwd-"));
  t.after(() => {
    rmSync(ws, { recursive: true, force: true });
    rmSync(otherCwd, { recursive: true, force: true });
  });

  const contractCli = join(ROOT, "scripts", "skill-contract.mjs");
  const memoryCli = join(ROOT, "scripts", "memory-ops.mjs");

  // 1. --context with --workspace from unrelated cwd
  const ctx = JSON.parse(execFileSync(
    process.execPath,
    [contractCli, "--context", "mc-copy", "--slug", "weekend", "--workspace", ws],
    { cwd: otherCwd, encoding: "utf8" }
  ));
  assert.deepEqual(ctx.destinations, ["campaigns/weekend/copy.md"]);

  // 2. Write deliverable in ws, run --finish from otherCwd via --workspace and via MC_WORKSPACE
  mkdirSync(join(ws, "campaigns", "weekend"), { recursive: true });
  writeFileSync(
    join(ws, "campaigns", "weekend", "copy.md"),
    "# 山风周末市集\n\n主稿正文内容。\n\n## 备选 A\n方向一。\n\n## 备选 B\n方向二。\n"
  );

  const finFlag = JSON.parse(execFileSync(
    process.execPath,
    [contractCli, "--finish", "mc-copy", "campaigns/weekend/copy.md", "--mode", "variants", "--workspace", ws],
    { cwd: otherCwd, encoding: "utf8" }
  ));
  assert.equal(finFlag.ok, true);
  assert.match(finFlag.card, /campaigns\/weekend\/copy\.md/);

  const finEnv = JSON.parse(execFileSync(
    process.execPath,
    [contractCli, "--finish", "mc-copy", "campaigns/weekend/copy.md"],
    { cwd: otherCwd, env: { ...process.env, MC_WORKSPACE: ws }, encoding: "utf8" }
  ));
  assert.equal(finEnv.ok, true);

  // 3. memory-ops init / read / check from otherCwd via --workspace
  const initRes = JSON.parse(execFileSync(
    process.execPath,
    [memoryCli, "init", "--workspace", ws],
    { cwd: otherCwd, encoding: "utf8" }
  ));
  assert.equal(initRes.created.length, 2);

  const checkRes = JSON.parse(execFileSync(
    process.execPath,
    [memoryCli, "check", "--workspace", ws],
    { cwd: otherCwd, encoding: "utf8" }
  ));
  assert.equal(checkRes.ok, true);
});

test("writing style, paid testing and first prices route independently of tool names", () => {
  assert.equal(routeSkill("用 DeepSeek 的口吻写三条朋友圈"), "mc-copy");
  assert.equal(routeSkill("在 DeepSeek 搜不到我们"), "mc-geo");
  assert.equal(routeSkill("新品第一次定价怎么定"), "mc-product");
  assert.equal(routeSkill("搜索广告怎么加否定词"), "mc-orchestrate");
  assert.equal(routeSkill("写朋友圈文案并做市场调研"), "mc-cmo");
});
