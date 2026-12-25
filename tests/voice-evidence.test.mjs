import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkVoiceEvidence, checkVoiceDraft } from "../scripts/voice-evidence.mjs";

const source = { id: "访谈01", text: "运费有点高。", redacted: true };
const entry = { source: source.id, quote: source.text, barrier: "运费" };
const check = (s, e) => checkVoiceEvidence({ sources: [s], entries: [e] });

test("保留逐字原话，分离推断与未知，记忆许可默认关闭", () => {
  for (const allowMemory of [undefined, false, "true"]) {
    assert.deepEqual(check({ ...source, allowMemory }, entry).records, [{
      原话: source.text, 来源: source.id, 购买阻力: "[推断] 运费",
      切换动机: "未提及", 记忆建议: "无明确许可，不写入",
    }]);
  }
  const result = check({ ...source, allowMemory: true }, { ...entry, switchMotive: "其他店包邮" });
  assert.equal(result.ok, true);
  assert.equal(result.records[0].切换动机, "[推断] 其他店包邮");
  assert.match(result.records[0].记忆建议, /候选/);
});

test("改写、空引语、来源错配、未脱敏及空输入均阻断，不输出部分候选", () => {
  for (const invalid of [{ quote: "我肯定会买。" }, { quote: " " }, { source: "访谈02" }]) {
    const result = checkVoiceEvidence({ sources: [source], entries: [entry, { ...entry, ...invalid }] });
    assert.equal(result.ok, false);
    assert.deepEqual(result.records, []);
  }
  assert.equal(check({ ...source, redacted: "true" }, entry).ok, false);
  assert.equal(checkVoiceEvidence({ sources: [source, source], entries: [entry] }).ok, false);
  assert.equal(checkVoiceEvidence({ sources: [], entries: [] }).ok, false);
});

test("CLI 仅输出核对结果，错误不回显原文或改写内容，不写记忆", t => {
  const cwd = mkdtempSync(join(tmpdir(), "voice-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = text => {
    writeFileSync(join(cwd, "voice.json"), text);
    return spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/voice-evidence.mjs", import.meta.url)), "voice.json"], { cwd, encoding: "utf8" });
  };
  const input = { sources: [{ ...source, allowMemory: true }], entries: [entry] };
  assert.equal(run(JSON.stringify(input)).status, 0);
  for (const text of [JSON.stringify({ ...input, entries: [{ ...entry, quote: "我肯定会买。" }] }), "{运费有点高"]) {
    const bad = run(text);
    assert.equal(bad.status, 1);
    assert.doesNotMatch(bad.stdout + bad.stderr, /运费|肯定/);
  }
  assert.deepEqual(readdirSync(cwd), ["voice.json"]);
});

test("checkVoiceDraft validates structure without voice.json and stays strict when voice.json exists", t => {
  const dir = mkdtempSync(join(tmpdir(), "voice-draft-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const good = "原话：运费有点高。\n来源：访谈01\n购买阻力：[推断] 运费\n切换动机：未提及\n记忆建议：无明确许可，不写入";
  const badLabel = good.replace("[推断] 运费", "运费");
  assert.equal(checkVoiceDraft(good, dir), undefined);
  assert.match(checkVoiceDraft(badLabel, dir), /\[推断\]/);
  writeFileSync(join(dir, "voice.json"), JSON.stringify({ sources: [source], entries: [entry] }));
  assert.equal(checkVoiceDraft(good, dir), undefined);
  assert.match(checkVoiceDraft(good.replace("运费有点高。", "我会买。"), dir), /voice\.json/);
});
