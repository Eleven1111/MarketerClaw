import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkManifests, checkSkillManifest, renderManifest } from "../.github/check-skill-manifests.mjs";

test("every registered skill has its generated host manifest and returns its own contract", () => {
  assert.equal(checkManifests(), 25);
});

test("missing or incorrect host adapters fail before a handoff, while optional judgment is independent", t => {
  const directory = mkdtempSync(join(tmpdir(), "mc-manifest-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const manifest = join(directory, "SKILL.md");
  const entry = join(directory, "contract.mjs");
  const generated = renderManifest("mc-copy");
  const check = () => checkSkillManifest("mc-copy", directory);
  assert.throws(check, /SKILL\.md/);
  for (const [from, to] of [
    ["name: mc-copy", "name: mc-cmo"], ["description:", "summary:"], ["node contract.mjs", "node missing.mjs"],
  ]) {
    writeFileSync(manifest, generated.replace(from, to));
    assert.throws(check, /incorrect SKILL\.md adapter/);
  }
  writeFileSync(manifest, generated + "\nUse the supplied evidence.\n");
  writeFileSync(entry, 'console.log(JSON.stringify({ skill: "mc-copy", files: ["copy.md"] }));\n');
  check();
  writeFileSync(entry, 'console.log(JSON.stringify({ skill: "mc-cmo", files: [] }));\n');
  assert.throws(check, /wrong contract/);
  rmSync(entry);
  assert.throws(check, /contract\.mjs/);
});
