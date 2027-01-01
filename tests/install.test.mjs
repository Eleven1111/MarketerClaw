import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  cpSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INSTALL = join(ROOT, "install.sh");
const SKILL_COUNT = readdirSync(join(ROOT, "skills")).filter((d) => d.startsWith("mc-")).length;

let work;
let tarballUrl;

// A local tarball with the same layout as GitHub's codeload archive
// (single top-level directory), so the piped path can be tested offline.
before(() => {
  work = mkdtempSync(join(tmpdir(), "mc-install-"));
  const stage = join(work, "stage", "MarketerClaw-main");
  mkdirSync(stage, { recursive: true });
  for (const entry of ["skills", "scripts", "memory/brand-memory.seed.md", "memory/default/profile.seed.md", "install.sh", "LICENSE"]) {
    cpSync(join(ROOT, entry), join(stage, entry), {
      recursive: true,
      verbatimSymlinks: true,
      filter: (src) => !src.endsWith("fingerprint.mjs"),
    });
  }
  const tgz = join(work, "mc.tar.gz");
  const r = spawnSync("tar", ["-czf", tgz, "-C", join(work, "stage"), "MarketerClaw-main"]);
  assert.equal(r.status, 0, r.stderr?.toString());
  tarballUrl = `file://${tgz}`;
});

after(() => rmSync(work, { recursive: true, force: true }));

function freshDir(name) {
  const dir = join(work, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

// Simulates `curl -fsSL …/install.sh | bash -s -- <args>`: script on stdin.
function runPiped(cwd, home, args = [], env = {}) {
  return spawnSync("bash", ["-s", "--", ...args], {
    cwd,
    input: readFileSync(INSTALL),
    env: { ...process.env, HOME: home, MC_TARBALL_URL: tarballUrl, ...env },
  });
}

function skillsIn(dir) {
  return existsSync(dir) ? readdirSync(dir).filter((d) => d.startsWith("mc-")) : [];
}

test("piped install from an empty directory downloads the source and installs every skill", () => {
  const cwd = freshDir("piped-empty");
  const home = freshDir("home-piped");
  const r = runPiped(cwd, home);
  assert.equal(r.status, 0, r.stderr.toString());
  assert.equal(skillsIn(join(home, ".openclaw", "skills")).length, SKILL_COUNT);
  assert.ok(existsSync(join(home, ".openclaw", "scripts", "check-deliverable.mjs")));
  assert.ok(existsSync(join(home, ".openclaw", "scripts", "calc-marketing.mjs")));
});

test("piped --local upgrade accepts unmodified skills but refuses a hand-edited prompt", () => {
  const ws = freshDir("ws-upgrade");
  const home = freshDir("home-upgrade");
  assert.equal(runPiped(ws, home, ["--local"]).status, 0);
  assert.equal(runPiped(ws, home, ["--local"]).status, 0);
  writeFileSync(join(ws, "skills", "mc-aigc", "SKILL.md"), "stale");

  const r = runPiped(ws, home, ["--local"]);
  assert.notEqual(r.status, 0);
  assert.equal(skillsIn(join(ws, "skills")).length, SKILL_COUNT);
  assert.equal(readFileSync(join(ws, "skills", "mc-aigc", "SKILL.md"), "utf-8"), "stale");
});

test("--local seeds memory/brand-memory.md and profile.md from .seed.md once and never overwrites them", () => {
  const ws = freshDir("ws-memory");
  const home = freshDir("home-memory");
  const seed = join(ws, "memory", "brand-memory.md");
  const profile = join(ws, "memory", "default", "profile.md");
  assert.equal(runPiped(ws, home, ["--local"]).status, 0);
  assert.equal(readFileSync(seed, "utf-8"), readFileSync(join(ROOT, "memory", "brand-memory.seed.md"), "utf-8"));
  assert.equal(readFileSync(profile, "utf-8"), readFileSync(join(ROOT, "memory", "default", "profile.seed.md"), "utf-8"));

  writeFileSync(seed, "my brand notes");
  const r = runPiped(ws, home, ["--local"]);
  assert.equal(r.status, 0, r.stderr.toString());
  assert.equal(readFileSync(seed, "utf-8"), "my brand notes");
});

test("--gemini and --codex install all 25 skills and scripts into host directories", () => {
  const home = freshDir("home-hosts");
  const rGem = runPiped(freshDir("cwd-gem"), home, ["--gemini"]);
  assert.equal(rGem.status, 0, rGem.stderr.toString());
  assert.equal(skillsIn(join(home, ".gemini", "skills")).length, SKILL_COUNT);
  assert.ok(existsSync(join(home, ".gemini", "scripts", "check-deliverable.mjs")));
  assert.ok(!existsSync(join(home, ".gemini", "scripts", "fingerprint.mjs")));

  const rCodex = runPiped(freshDir("cwd-codex"), home, ["--codex"]);
  assert.equal(rCodex.status, 0, rCodex.stderr.toString());
  assert.equal(skillsIn(join(home, ".codex", "skills")).length, SKILL_COUNT);
  assert.ok(existsSync(join(home, ".codex", "scripts", "check-deliverable.mjs")));
  assert.ok(!existsSync(join(home, ".codex", "scripts", "fingerprint.mjs")));

  // Local checkout mode must also exclude gitignored files (e.g. retired fingerprint.mjs)
  const localHome = freshDir("home-local-checkout");
  const rLocalCheckout = spawnSync("bash", [INSTALL, "--gemini"], {
    cwd: ROOT,
    env: { ...process.env, HOME: localHome },
  });
  assert.equal(rLocalCheckout.status, 0, rLocalCheckout.stderr.toString());
  assert.ok(existsSync(join(localHome, ".gemini", "scripts", "calc-marketing.mjs")));
  assert.ok(!existsSync(join(localHome, ".gemini", "scripts", "fingerprint.mjs")));
});

test("global installs do not drop a memory/ dir next to the skills", () => {
  const home = freshDir("home-nomem");
  assert.equal(runPiped(freshDir("cwd-nomem"), home, ["--codex"]).status, 0);
  assert.ok(!existsSync(join(home, ".codex", "memory")));
});

test("./install.sh --local run from a checkout root is a no-op, not a self-deletion", () => {
  const repo = join(work, "repo-copy");
  for (const entry of ["skills", "scripts", "install.sh"]) {
    cpSync(join(ROOT, entry), join(repo, entry), { recursive: true });
  }
  const r = spawnSync("bash", [join(repo, "install.sh"), "--local"], {
    cwd: repo,
    env: { ...process.env, HOME: freshDir("home-self") },
  });
  assert.equal(r.status, 0, r.stderr.toString());
  assert.match(r.stdout.toString(), /already installed in place/);
  assert.equal(skillsIn(join(repo, "skills")).length, SKILL_COUNT);
});

test("skill names that are not mc-<name> are rejected before anything is deleted", () => {
  const home = freshDir("home-invalid");
  const target = join(home, "ws");
  mkdirSync(join(target, "skills", "mc-keep"), { recursive: true });
  const r = spawnSync("bash", [INSTALL, target, ".."], {
    env: { ...process.env, HOME: home },
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr.toString(), /Invalid skill name/);
  assert.ok(existsSync(join(target, "skills", "mc-keep")), "existing install was touched");
});

test("a failed download exits non-zero with a clear message", () => {
  const r = runPiped(freshDir("piped-fail"), freshDir("home-fail"), [], {
    MC_TARBALL_URL: `file://${join(work, "does-not-exist.tar.gz")}`,
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr.toString(), /Download failed/);
});

function querySkill(entry) {
  const query = spawnSync(process.execPath, [entry], { cwd: work, encoding: "utf8" });
  assert.equal(query.status, 0, query.stderr);
  return JSON.parse(query.stdout);
}

test("a partial install dispatches from the skill entry in an unrelated working directory", () => {
  const ws = freshDir("partial-contract");
  assert.equal(runPiped(ws, freshDir("home-partial"), ["--local", "mc-review"]).status, 0);
  const result = querySkill(join(ws, "skills", "mc-review", "contract.mjs"));
  assert.deepEqual(readFileSync(join(result.scriptsDir, "MarketerClaw.LICENSE")), readFileSync(join(ROOT, "LICENSE")));
  assert.equal(result.skill, "mc-review");
  assert.deepEqual(result.files, ["review.md"]);
  assert.ok(result.referenceTopics.includes("compliance-cn"));
});

test("standalone package tree carries its executable contract, data and gate", () => {
  const stage = freshDir("packed-skills");
  const packed = spawnSync("bash", [join(ROOT, ".github/stage-skill.sh"), "mc-review", stage]);
  assert.equal(packed.status, 0, packed.stderr.toString());
  const archive = join(work, "review.skill");
  const zip = spawnSync("zip", ["-qr", archive, "mc-review"], { cwd: stage });
  assert.equal(zip.status, 0, zip.stderr.toString());
  const extracted = freshDir("unpacked release");
  const unzip = spawnSync("unzip", ["-q", archive, "-d", extracted]);
  assert.equal(unzip.status, 0, unzip.stderr.toString());
  const dir = join(extracted, "mc-review");
  assert.deepEqual(readFileSync(join(dir, "LICENSE")), readFileSync(join(ROOT, "LICENSE")));
  const result = querySkill(join(dir, "contract.mjs"));
  assert.equal(result.skill, "mc-review");
  assert.ok(result.referenceTopics.includes("compliance-cn"));
  assert.ok(!existsSync(join(dir, "scripts", "fingerprint.mjs")));
  const artifact = join(freshDir("campaigns/release"), "review.md");
  writeFileSync(artifact, "# 合规审查\n有待人工复核。");
  const gate = spawnSync(process.execPath, [join(result.scriptsDir, result.finish[0]), ...result.finish.slice(1, -1), artifact], { cwd: work });
  assert.equal(gate.status, 0, gate.stderr.toString());
  assert.equal(JSON.parse(gate.stdout).ok, true);
});

test("global memory initialization uses installed seeds from a different workspace", () => {
  const home = freshDir("home-global-seeds");
  const ws = freshDir("campaigns-global-memory");
  assert.equal(runPiped(ws, home, ["--codex", "mc-memory"]).status, 0);
  const script = join(home, ".codex/scripts/memory-ops.mjs");
  const run = spawnSync(process.execPath, [script, "init"], { cwd: ws });
  assert.equal(run.status, 0, run.stderr.toString());
  assert.equal(readFileSync(join(ws, "memory/brand-memory.md"), "utf8"), readFileSync(join(ROOT, "memory/brand-memory.seed.md"), "utf8"));
});

test("conflicting Global skill stops the entire batch before replacing anything", () => {
  const ws = freshDir("ws-conflict");
  const skill = freshDir("ws-conflict/skills/mc-cmo");
  const file = join(skill, "SKILL.md");
  writeFileSync(file, "---\nname: mc-cmo\n---\nMarketerClaw Global · brand-brain/");
  const r = runPiped(ws, freshDir("home-conflict"), ["--local", "mc-copy", "mc-cmo"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr.toString(), /mc-cmo/);
  assert.match(readFileSync(file, "utf8"), /Global/);
  assert.deepEqual(skillsIn(join(ws, "skills")), ["mc-cmo"]);
  assert.ok(!existsSync(join(ws, "scripts")));
});

test("custom files in a managed install survive a rejected upgrade", () => {
  const ws = freshDir("ws-custom");
  const run = () => runPiped(ws, freshDir("home-custom"), ["--local", "mc-brand"]);
  assert.equal(run().status, 0);
  const file = join(ws, "skills/mc-brand/custom.md");
  writeFileSync(file, "my notes");
  assert.notEqual(run().status, 0);
  assert.equal(readFileSync(file, "utf8"), "my notes");
});

function checkLocalReferences(skill, dir) {
  const missing = [];
  for (const path of readdirSync(dir, { recursive: true }).filter(f => f.endsWith(".md"))) {
    const text = readFileSync(join(dir, path), "utf8");
    for (const [, ref] of text.matchAll(/`([^`\n]*mc-[\w-]+\/[\w/-]+\.md)`/g)) {
      const target = resolve(dir, dirname(path), ref);
      if (!target.startsWith(dir + "/") || !existsSync(target)) missing.push(skill + "/" + path + ": " + ref);
    }
  }
  if (skill === "mc-selection") {
    for (const ref of ["mc-dtc/dtc-stack-localization.md", "mc-product/physical-craft-premium.md",
      "mc-orchestrate/light-campaign.md", "mc-retain/behavior-stage-incentives.md"]) {
      assert.ok(existsSync(join(dir, "references", ref)), ref);
    }
  }
  return missing;
}

test("all standalone packages carry their own referenced methods", () => {
  const missing = [];
  for (const skill of skillsIn(join(ROOT, "skills"))) {
    const stage = freshDir("stage-" + skill);
    const r = spawnSync("bash", [join(ROOT, ".github/stage-skill.sh"), skill, stage]);
    assert.equal(r.status, 0, r.stderr.toString());
    const dir = join(stage, skill);
    assert.equal(querySkill(join(dir, "contract.mjs")).skill, skill);
    missing.push(...checkLocalReferences(skill, dir));
  }
  assert.deepEqual(missing, []);
});

test("partial install resolves cross-skill references without installing sibling skills", () => {
  const ws = freshDir("ws-references");
  const r = runPiped(ws, freshDir("home-references"), ["--local", "mc-review"]);
  assert.equal(r.status, 0, r.stderr.toString());
  assert.deepEqual(skillsIn(join(ws, "skills")), ["mc-review"]);
  assert.deepEqual(checkLocalReferences("mc-review", join(ws, "skills/mc-review")), []);
});

test("seamless upgrade from both 65addaa and 811ae96 official installs succeeds", (t) => {
  const revs = ["65addaa", "811ae96"];
  for (const rev of revs) {
    const present = spawnSync("git", ["-C", ROOT, "cat-file", "-e", `${rev}^{commit}`]).status === 0;
    if (!present) {
      if (!process.env.CI) {
        t.skip("requires full git history for 65addaa and 811ae96");
        return;
      }
      assert.fail(`missing commit ${rev} in CI checkout; ensure actions/checkout uses fetch-depth: 0`);
    }
  }
  for (const rev of revs) {
    const oldRepo = freshDir("old-repo-" + rev);
    const extract = spawnSync("bash", ["-c", `git -C "${ROOT}" archive "${rev}" | tar -x -C "${oldRepo}"`]);
    assert.equal(extract.status, 0, extract.stderr?.toString());
    const ws = freshDir("ws-from-" + rev);
    const home = freshDir("home-from-" + rev);
    const oldInstall = spawnSync("bash", [join(oldRepo, "install.sh"), ws], { env: { ...process.env, HOME: home } });
    assert.equal(oldInstall.status, 0, `${rev} old install failed: ${oldInstall.stderr?.toString()}`);
    const upgrade = spawnSync("bash", [INSTALL, ws], { env: { ...process.env, HOME: home } });
    assert.equal(upgrade.status, 0, `${rev} upgrade failed: ${upgrade.stderr?.toString()}`);
    assert.equal(skillsIn(join(ws, "skills")).length, SKILL_COUNT);
    assert.ok(existsSync(join(ws, "skills", "mc-aigc", ".marketerclaw-main.sha256")));
  }
});

test("--force backs up conflicting local edits into .mc-backup-* and upgrades cleanly", () => {
  const ws = freshDir("ws-force");
  const home = freshDir("home-force");
  assert.equal(runPiped(ws, home, ["--local", "mc-aigc"]).status, 0);
  const edited = join(ws, "skills", "mc-aigc", "SKILL.md");
  writeFileSync(edited, "custom local edit");
  assert.notEqual(runPiped(ws, home, ["--local", "mc-aigc"]).status, 0);
  const forced = runPiped(ws, home, ["--force", "--local", "mc-aigc"]);
  assert.equal(forced.status, 0, forced.stderr.toString());
  const backups = readdirSync(join(ws, "skills")).filter(n => n.startsWith(".mc-backup-"));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(join(ws, "skills", backups[0], "mc-aigc", "SKILL.md"), "utf8"), "custom local edit");
  assert.notEqual(readFileSync(edited, "utf8"), "custom local edit");
});

test("standalone packages exclude cut weights/decision docs and keep research-protocol scoped to mc-research", () => {
  for (const [skill, expectProtocol] of [["mc-review", false], ["mc-research", true]]) {
    const stage = freshDir("clean-pkg-" + skill);
    const r = spawnSync("bash", [join(ROOT, ".github/stage-skill.sh"), skill, stage]);
    assert.equal(r.status, 0, r.stderr.toString());
    const dir = join(stage, skill);
    for (const banned of ["sector-weights.json", "warning-weights.json", "decision-checks.md", "research-protocol.md"]) {
      assert.ok(!existsSync(join(dir, "scripts", banned)), `${skill} shipped scripts/${banned}`);
    }
    assert.equal(existsSync(join(dir, "references", "research-protocol.md")), expectProtocol, skill);
  }
});

test("--claude supports a selective Claude Code installation", () => {
  const home = freshDir("claude-home");
  const run = runPiped(freshDir("claude-cwd"), home, ["--claude", "mc-copy"]);
  assert.equal(run.status, 0, run.stderr?.toString());
  assert.ok(existsSync(join(home, ".claude/skills/mc-copy/SKILL.md")));
  const scripts = join(home, ".claude/scripts");
  assert.ok(existsSync(join(scripts, "skill-contract.mjs")));
  const scan = spawnSync(process.execPath, ["--input-type=module", "-e",
    'import {screenClaims} from "./compliance-scanner.mjs";console.log(screenClaims("保本保收益")[0].phrase)'], {cwd:scripts});
  assert.equal(scan.stdout.toString().trim(),"保本");
});
