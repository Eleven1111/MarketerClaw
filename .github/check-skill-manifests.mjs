#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../scripts/is-main.mjs";
import { SKILLS as contracts } from "../scripts/skill-registry.mjs";
import { SKILLS as display } from "../webui/src/lib/types.ts";

const skillsDir = fileURLToPath(new URL("../skills/", import.meta.url));
const descriptions = JSON.parse(readFileSync(new URL("./skill-descriptions.json", import.meta.url), "utf8"));
const launcher = "contract.mjs";

export function renderManifest(skill) {
  const info = display.find(({ id }) => id === skill);
  if (!info || !descriptions[skill] || !Object.hasOwn(contracts, skill)) throw Error("Unknown skill: " + skill);
  return [
    "---", "name: " + skill, "description: " + descriptions[skill], "---", "",
    "在项目工作区运行 `node <本技能目录>/" + launcher + "`（若在本技能目录运行 `node " + launcher + "`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。", "",
  ].join("\n");
}

export function checkSkillManifest(skill, directory) {
  const expected = renderManifest(skill);
  const text = readFileSync(join(directory, "SKILL.md"), "utf8").replaceAll("\r\n", "\n");
  // Optional evaluated guidance may follow the generated adapter as its own paragraph.
  if (text !== expected && !text.startsWith(expected + "\n")) {
    throw Error(skill + ": incorrect SKILL.md adapter (generate with --emit " + skill + ")");
  }
  const output = execFileSync(process.execPath, [launcher], { cwd: directory, encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"] });
  const result = JSON.parse(output);
  if (result.skill !== skill || JSON.stringify(result.files) !== JSON.stringify(contracts[skill].files)) {
    throw Error(skill + ": launcher returned the wrong contract");
  }
}

export function checkManifests() {
  const dirs = readdirSync(skillsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name.startsWith("mc-"))
    .map(entry => entry.name).sort();
  const registered = Object.keys(contracts).sort();
  const displayed = display.map(info => info.id).sort();
  if (dirs.join("\n") !== registered.join("\n") || dirs.join("\n") !== displayed.join("\n")) {
    throw Error("Skill directories, display metadata and executable contracts must have identical IDs");
  }
  for (const skill of registered) checkSkillManifest(skill, join(skillsDir, skill));
  return registered.length;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    if (!args.length || (args.length === 1 && args[0] === "--check")) {
      console.log("Verified skill manifests and launchers:", checkManifests());
    } else if (args.length === 2 && args[0] === "--emit") {
      process.stdout.write(renderManifest(args[1]));
    } else throw Error("Usage: check-skill-manifests.mjs [--check | --emit <skill>]");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
