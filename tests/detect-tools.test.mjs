import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CAPABILITIES,
  SKILL_CAPABILITIES,
  defaultSkillRoots,
  detectTools,
  findExecutable,
  findInstalledSkill,
  formatDisplayPath,
  formatReport,
  parseArgs,
} from "../scripts/detect-tools.mjs";
import { SKILLS } from "../scripts/skill-contract.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "detect-tools.mjs");

function makeTempEnv() {
  return mkdtempSync(join(tmpdir(), "mc-detect-tools-"));
}

test("standalone environment: empty PATH and empty HOME gracefully returns mode=standalone with all fallbacks", () => {
  const dir = makeTempEnv();
  try {
    const res = detectTools({
      homeDir: dir,
      env: { PATH: "", HOME: dir },
      pathEnv: "",
    });
    assert.equal(res.mode, "standalone");
    assert.equal(res.summary.detected_capabilities, 0);
    assert.equal(res.summary.total_capabilities, Object.keys(CAPABILITIES).length);
    for (const cap of res.capabilities) {
      assert.equal(cap.status, "unavailable");
      assert.deepEqual(cap.detected, []);
      assert.equal(cap.action, CAPABILITIES[cap.id].fallback);
    }
    const text = formatReport(res);
    assert.match(text, /Mode: standalone/);
    assert.match(text, /\[FALLBACK\]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("enhanced environment: detects executable CLIs, ignores non-executable files, scans plugin skill globs & env dirs, and redacts HOME", () => {
  const dir = makeTempEnv();
  try {
    const binDir = join(dir, "bin");
    const ghostDir = join(dir, "custom-ghost-niche");
    const customSkills = join(dir, "extra-skills");
    const pluginSkill = join(dir, ".gemini", "config", "plugins", "demo-pack", "skills", "wechat-layout");
    const directSkill = join(dir, ".agents", "skills", "agent-reach");
    const customSkill = join(customSkills, "shortdrama-producer");

    mkdirSync(binDir, { recursive: true });
    mkdirSync(ghostDir, { recursive: true });
    mkdirSync(pluginSkill, { recursive: true });
    mkdirSync(directSkill, { recursive: true });
    mkdirSync(customSkill, { recursive: true });

    // Executable CLI
    const execPath = join(binDir, "defuddle");
    writeFileSync(execPath, "#!/bin/sh\necho ok\n");
    chmodSync(execPath, 0o755);

    // Non-executable file with CLI name should be ignored on POSIX
    const nonExecPath = join(binDir, "yt-dlp");
    writeFileSync(nonExecPath, "not executable");
    chmodSync(nonExecPath, 0o644);

    // Skill markers
    writeFileSync(join(pluginSkill, "SKILL.md"), "---\nname: wechat-layout\n---\n");
    writeFileSync(join(directSkill, "SKILL.md"), "---\nname: agent-reach\n---\n");
    writeFileSync(join(customSkill, "SKILL.md"), "---\nname: shortdrama-producer\n---\n");

    const env = {
      PATH: binDir,
      HOME: dir,
      GHOST_NICHE_DIR: ghostDir,
      MC_SKILL_ROOTS: customSkills,
    };

    const res = detectTools({ homeDir: dir, env, pathEnv: binDir, platform: "darwin" });
    assert.equal(res.mode, "enhanced");
    assert.equal(res.summary.detected_capabilities, 5);

    const byId = Object.fromEntries(res.capabilities.map((c) => [c.id, c]));
    assert.equal(byId.web_extract.status, "available");
    assert.deepEqual(byId.web_extract.detected, [{ kind: "cli", name: "defuddle", path: "~/bin/defuddle" }]);

    assert.equal(byId.social_search.status, "available");
    assert.equal(byId.social_search.detected.some((d) => d.name === "yt-dlp"), false, "non-executable file must be ignored");
    assert.deepEqual(byId.social_search.detected, [{ kind: "skill", name: "agent-reach", path: "~/.agents/skills/agent-reach/SKILL.md" }]);

    assert.equal(byId.niche_scoring.status, "available");
    assert.deepEqual(byId.niche_scoring.detected, [{ kind: "env_dir", name: "GHOST_NICHE_DIR", path: "~/custom-ghost-niche" }]);

    assert.equal(byId.editorial_cn.status, "available");
    assert.deepEqual(byId.editorial_cn.detected, [
      { kind: "skill", name: "wechat-layout", path: "~/.gemini/config/plugins/demo-pack/skills/wechat-layout/SKILL.md" },
    ]);

    assert.equal(byId.media_assets.status, "available");
    assert.deepEqual(byId.media_assets.detected, [
      { kind: "skill", name: "shortdrama-producer", path: "~/extra-skills/shortdrama-producer/SKILL.md" },
    ]);

    assert.equal(byId.browser_readonly.status, "unavailable");

    // rawPaths disables ~ shortening
    const rawRes = detectTools({ homeDir: dir, env, pathEnv: binDir, platform: "darwin", rawPaths: true });
    const rawWeb = rawRes.capabilities.find((c) => c.id === "web_extract");
    assert.equal(rawWeb.detected[0].path, execPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("skill & capability scoping + standalone-only skills + error validation", () => {
  const dir = makeTempEnv();
  try {
    const research = detectTools({ skill: "mc-research", homeDir: dir, env: { PATH: "" }, pathEnv: "" });
    assert.deepEqual(
      research.capabilities.map((c) => c.id),
      ["social_search", "web_extract", "niche_scoring"],
    );

    const brand = detectTools({ skill: "mc-brand", homeDir: dir, env: { PATH: "" }, pathEnv: "" });
    assert.equal(brand.mode, "standalone");
    assert.deepEqual(brand.capabilities, []);
    assert.match(brand.note, /内置零依赖脚本/);

    const capOnly = detectTools({ capability: "editorial_cn", homeDir: dir, env: { PATH: "" }, pathEnv: "" });
    assert.deepEqual(capOnly.capabilities.map((c) => c.id), ["editorial_cn"]);

    assert.throws(() => detectTools({ skill: "mc-does-not-exist", homeDir: dir, pathEnv: "" }), /Unknown MarketerClaw skill/);
    assert.throws(() => detectTools({ skill: "toString", homeDir: dir, pathEnv: "" }), /Unknown MarketerClaw skill/);
    assert.throws(() => detectTools({ capability: "nonexistent_cap", homeDir: dir, pathEnv: "" }), /Unknown capability/);
    assert.throws(() => detectTools({ capability: "constructor", homeDir: dir, pathEnv: "" }), /Unknown capability/);

    // Symlinked plugin directory and tilde-expanded env vars
    const realPlugin = join(dir, "real-plugin");
    const realSkill = join(realPlugin, "skills", "writing-core");
    const pluginsDir = join(dir, ".gemini", "config", "plugins");
    const tildeGhost = join(dir, "gn-tilde");
    mkdirSync(realSkill, { recursive: true });
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(tildeGhost, { recursive: true });
    writeFileSync(join(realSkill, "SKILL.md"), "---\nname: writing-core\n---\n");
    symlinkSync(realPlugin, join(pluginsDir, "linked-plugin"));

    const edgeRes = detectTools({
      homeDir: dir,
      env: { PATH: "", GHOST_NICHE_DIR: "~/gn-tilde" },
      pathEnv: "",
    });
    const editorial = edgeRes.capabilities.find((c) => c.id === "editorial_cn");
    const niche = edgeRes.capabilities.find((c) => c.id === "niche_scoring");
    assert.equal(editorial.status, "available");
    assert.equal(editorial.detected[0].name, "writing-core");
    assert.equal(niche.status, "available");
    assert.equal(niche.detected[0].path, "~/gn-tilde");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI execution: standalone JSON exits 0; unknown flags, missing values, and conflicting flags exit 1", () => {
  const dir = makeTempEnv();
  try {
    const out = execFileSync(process.execPath, [SCRIPT, "--skill", "mc-research", "--json"], {
      env: { PATH: "", HOME: dir, USERPROFILE: dir },
      encoding: "utf-8",
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.mode, "standalone");
    assert.equal(parsed.scope.skill, "mc-research");
    assert.equal(parsed.capabilities.length, 3);

    assert.throws(() => parseArgs(["--skill"]), /requires a skill name/);
    assert.throws(() => parseArgs(["--skill", "--json"]), /requires a skill name/);
    assert.throws(() => parseArgs(["--skill", "mc-copy", "--capability", "editorial_cn"]), /Cannot combine/);
    assert.throws(() => parseArgs(["--bogus"]), /Unknown argument/);

    for (const badArgs of [["--skill", "mc-nonexistent"], ["--capability", "bad"], ["--unknown"]]) {
      assert.throws(
        () => execFileSync(process.execPath, [SCRIPT, ...badArgs], { stdio: "pipe" }),
        (err) => err.status === 1,
      );
    }

    // Invoking via a symlinked directory (like macOS /var -> /private/var or symlinked host scripts/) must still run CLI
    const linkedScripts = join(dir, "linked-scripts");
    symlinkSync(join(ROOT, "scripts"), linkedScripts);
    const linkedOut = execFileSync(process.execPath, [join(linkedScripts, "detect-tools.mjs"), "--skill", "mc-copy", "--json"], {
      env: { PATH: "", HOME: dir, USERPROFILE: dir },
      encoding: "utf-8",
    });
    const linkedParsed = JSON.parse(linkedOut);
    assert.equal(linkedParsed.scope.skill, "mc-copy");
    assert.equal(linkedParsed.mode, "standalone");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("helper unit coverage: formatDisplayPath, findExecutable, findInstalledSkill, defaultSkillRoots", () => {
  const dir = makeTempEnv();
  try {
    assert.equal(formatDisplayPath(join(dir, "foo"), dir, false), "~/foo");
    assert.equal(formatDisplayPath(join(dir, "foo"), dir, true), join(dir, "foo"));
    assert.equal(formatDisplayPath("/opt/bin/x", dir, false), "/opt/bin/x");
    assert.equal(findExecutable("missing", { pathEnv: "" }), null);
    assert.equal(findInstalledSkill("missing", [dir]), null);

    const roots = defaultSkillRoots({ homeDir: dir, env: { MC_SKILL_ROOTS: `${dir}/r1${delimiter}${dir}/r2` } });
    assert.ok(roots.includes(join(dir, ".claude", "skills")));
    assert.equal(roots[0], resolve(dir, "r1"));
    assert.equal(roots[1], resolve(dir, "r2"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("every scoped adapter resolves to a registered skill and executable fallback", () => {
  for (const skill of Object.keys(SKILLS)) {
    const result = detectTools({ skill, skillRoots: [], pathEnv: "" });
    const scoped = SKILL_CAPABILITIES[skill] ?? [];
    assert.deepEqual(result.capabilities.map(c => c.id).sort(), [...scoped].sort());
    for (const cap of result.capabilities) assert.equal(cap.action, CAPABILITIES[cap.id].fallback);
  }
  for (const skill of Object.keys(SKILL_CAPABILITIES)) assert.ok(Object.hasOwn(SKILLS, skill));
  assert.doesNotMatch(readFileSync(SCRIPT, "utf8"), /\/(Users|home)\/[a-zA-Z0-9_-]+\//);
});

test("editorial guidance reads whole drafts and keeps writing-core optional", () => {
  const editorial = CAPABILITIES.editorial_cn;
  assert.ok(editorial.skills.includes("writing-core"));
  assert.ok(!editorial.skills.includes("chinese-nonfiction-style"));
  assert.match(editorial.guardrail, /重读全文/);
  assert.match(editorial.fallback, /通读全文/);
  for (const skill of ["mc-content", "mc-copy"]) {
    assert.ok(SKILL_CAPABILITIES[skill].includes("editorial_cn"));
  }
});

test("mc-aigc probes local video tools independently from generation and social search", t => {
  const dir = makeTempEnv();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const clis = ["ffmpeg", "ffprobe", "yt-dlp"];
  for (const name of clis) writeFileSync(join(dir, name), "#!/bin/sh\n", { mode: 0o700 });
  const { capabilities } = detectTools({ skill: "mc-aigc", skillRoots: [], pathEnv: dir });
  assert.deepEqual(capabilities.map(c => c.id), ["media_assets", "video_inspect", "social_search"]);
  assert.deepEqual(capabilities[1].detected.map(d => d.name), clis);
  assert.equal(capabilities[1].status, "available");
  assert.match(capabilities[1].guardrail, /授权/);
});
