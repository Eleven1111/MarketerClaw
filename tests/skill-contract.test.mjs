import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";
import { SKILLS, ownerFor, routeSkill, dispatchRequest, skillContract, finishDelivery } from "../scripts/skill-contract.mjs";
import { checkCitations } from "../scripts/check-citations.mjs";

test("registered dispatch and installed skill IDs agree", () => {
  const dirs = readdirSync(new URL("../skills/", import.meta.url), { withFileTypes: true });
  assert.deepEqual(Object.keys(SKILLS).sort(), dirs.filter(d => d.isDirectory() && d.name.startsWith("mc-")).map(d => d.name).sort());
  const files = Object.values(SKILLS).flatMap(s => s.files);
  assert.equal(new Set(files).size, files.length);
  for (const [skill, spec] of Object.entries(SKILLS)) {
    for (const file of spec.files) assert.equal(ownerFor(file.replace("{平台}", "小红书")), skill);
    assert.equal(skillContract(skill).skill, skill);
  }
});

test("only complete campaign-relative artifact paths resolve", () => {
  for (const invalid of ["", "../copy.md", "foo/content/x.md", "content/x/y.md", "content/.md", "xcopy.md", "poster.css"]) {
    assert.equal(ownerFor(invalid), null, invalid);
  }
  assert.equal(ownerFor("poster.html"), "mc-poster");
  assert.equal(ownerFor("storyteller.md"), "mc-brand");
});

test("explicit skill wins and ambiguous natural language reaches the CMO", () => {
  assert.deepEqual(dispatchRequest("帮我搭看板"), { entry: "mc-cmo", skill: "mc-analytics" });
  assert.deepEqual(dispatchRequest("/mc-copy 搭看板"), { entry: "mc-copy", skill: "mc-copy" });
  assert.equal(routeSkill("/mc-copy 搭看板"), "mc-copy");
  assert.equal(routeSkill("帮我搭看板"), "mc-analytics");
  assert.equal(routeSkill("写文案和竞品分析"), "mc-cmo");
  assert.equal(routeSkill("明天"), "mc-cmo");
  assert.throws(() => routeSkill("/mc-typox 做分析"), /unknown/i);
  assert.equal(routeSkill("my copyright claim"), "mc-cmo");
});

test("measured data requires a nonempty named source or another supported marker", () => {
  assert.equal(checkCitations("转化率 10% [实测·订单后台]").length, 0);
  assert.equal(checkCitations("转化率 10% [实测· ]").length, 1);
});

test("optional requested modes and ordinary channel checks reach the finished deliverable", () => {
  const file = "campaigns/demo/copy.md";
  assert.equal(finishDelivery("mc-copy", file, "正文").ok, true);
  assert.equal(finishDelivery("mc-copy", file, "正文", "variants").ok, false);
  assert.equal(finishDelivery("mc-copy", file, "主稿\n备选 A\n备选 B", "variants").ok, true);
  const channel = finishDelivery("mc-orchestrate", "campaigns/demo/channel.md", "正文");
  assert.equal(channel.warnings.missingFields.length, 6);
  assert.throws(() => finishDelivery("mc-copy", "campaigns/demo/brief.md", "正文"), /not registered/);
  assert.throws(() => finishDelivery("mc-copy", "/tmp/copy.md", "正文"), /campaigns/);
});


test("host-discovered skills expose matching metadata and a runnable selective contract", () => {
  for (const id of Object.keys(SKILLS)) {
    const dir = new URL("../skills/" + id + "/", import.meta.url);
    const manifest = readFileSync(new URL("SKILL.md", dir), "utf8");
    const metadata = manifest.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] ?? "";
    assert.equal(metadata.match(/^name: (.+)$/m)?.[1], id);
    assert.match(metadata, /^description: \S/m);
    const entry = fileURLToPath(new URL("contract.mjs", dir));
    const result = JSON.parse(execFileSync(process.execPath, [entry], { cwd: tmpdir(), encoding: "utf8" }));
    assert.equal(result.skill, id);
    assert.deepEqual(result.files, SKILLS[id].files);
  }
});

test("a publishable PDP with an unregistered filename fails the copy handoff", () => {
  for (const filename of ["product-page.md", "detail-page.md"]) {
    assert.throws(() => finishDelivery("mc-copy", "campaigns/yewu-commute-cn/" + filename, "产品详情页正文"), /not registered/);
  }
  const result = finishDelivery("mc-copy", "campaigns/yewu-commute-cn/copy.md", "产品详情页正文");
  assert.equal(result.ok, true);
  assert.match(result.card, /copy\.md/);
});

test("negative clauses do not swallow crisis questions, attributive clauses, new tasks or explicit tiers", () => {
  assert.equal(routeSkill("要不要发声明"), "mc-diagnose");
  assert.equal(routeSkill("不要做海报只要标题"), "mc-copy");
  assert.equal(routeSkill("不用写文案，改为做海报"), "mc-poster");
  assert.equal(routeSkill("写一版不要自嗨的广告文案"), "mc-copy");
  assert.equal(routeSkill("主打零糖不用戒奶茶的海报"), "mc-poster");
  assert.equal(routeSkill("针对不想运动也不用节食的人群做市场调研"), "mc-research");
  assert.equal(dispatchRequest("市场调研，不要全面尽调").researchLevel, "quick");
  assert.equal(routeSkill("不做深度调研，只做竞品分析"), "mc-monitor");
});
