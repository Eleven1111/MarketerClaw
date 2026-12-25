import { createHash } from "node:crypto";
import {
  cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "./is-main.mjs";

const source = fileURLToPath(new URL("../skills/", import.meta.url));
const receipt = ".marketerclaw-main.sha256";

// Unmarked official skill trees from 65addaa (pre-PR #27) and 811ae96 (origin/main).
const LEGACY_MAIN_HASHES = {
  "mc-aigc": [
    "f834742e09c7f6dabadb8773463879f7204e4e59fb989518af03fe27c8bc7675",
    "285106cac70ebad7bf5024e4c30d19826fbe34684918d87289c722a085ada7d6",
  ],
  "mc-analytics": [
    "c74a3e0cb70774652867847b60f619c35fa38eb7ffc53cbd14717bceb1dfb546",
    "f6509c2f0ed97815d72b987d8cd5a6c8dde602dca235e417463ef5fbcec403e8",
  ],
  "mc-automation": [
    "6bd0f62662d6cebddf60e2ab00b34bcd1ae14c8574d75117edf4e316a7768b92",
    "293cfae00eee6a6fd03c0147ddd130832c8cde83872dcdc039d0715dba3cb8d3",
  ],
  "mc-brand": [
    "f3c74f4aafb2abb193c8ae74c65fa1b0bf6d4dadaebcf2eb382e4473c89e45e7",
    "a9f386af09742ad73968cbfd4896aefe2e717976145ba5404ccade25cfe811e1",
  ],
  "mc-cmo": [
    "0ac7161d52f3e954c127a2a215296f8075091bf66bba139d0d9d434c96950200",
    "145b25f067c488a8df2d99c69626d933cf5b2c4b38d93bd2dd799209295bbb2b",
  ],
  "mc-community": [
    "7e548abdec017e8c9c5cfd95e7f86b2752aa7402effe9882ab5c229fb169a745",
    "8a78956b88f120766c21baeb237b0cce8800be66da780484d120c699bcdd661d",
  ],
  "mc-content": [
    "4aefed19b4bb907a6f22ef83b0a099ff3b3f87bb47e69a059712ce3899cc80b9",
    "f8109cc0adb2e08c550ee3d7a86c49be550bf81d16e4a68386604ff1d01cfc46",
  ],
  "mc-copy": [
    "0adde302d9945b1db695cf5ef1a4d23bab4a11b8bdac5ce03e17a64eeb154732",
    "6cd8dd14a068d35713cb2133a3c37148e7e04dde3399515d98c185187bc210aa",
  ],
  "mc-diagnose": [
    "3a107147cac3f42afde5ea986cd6ea9b09986f9741cab49066ee4e9e2d2063ae",
    "222215d6a336a5b7b41c490765c9c7a26ff4c45afd656e2749814d922e004c98",
  ],
  "mc-dtc": [
    "e35fa2e38e883f6e2aae83bee74c9eaf348b86f456d0e738466ce729a479148f",
    "c293a40fbffa2900571a5f70c85500a0df4e1bd229e5d1490e27052eca91d7d2",
  ],
  "mc-geo": [
    "de530e9ddec6c01cbe385c52a7eb6e037121f013252564f1dcbde97dc8d41354",
    "f1b6423b0bf01a1109e1d287d7304e80400de581fb9cf0381cc020868747ed52",
  ],
  "mc-insight": [
    "7765946f0d94c09354d2d4e4d1269108816edf9edd9bbc81822c5e4eb6adb3c6",
    "3d1202c7a22540410ee2a4942d01cc0705a9fba4d3f7199f34324c2d64bca20f",
  ],
  "mc-kol": [
    "346e8546b6dad7e1e3d5a18898080e2f9447b1fce24159544323be9fa1ffd25a",
    "03fd05e5c2a8b012a8326097457773aa55a5446570e7bc19b96c812bad90b431",
  ],
  "mc-livestream": [
    "682407cc07c80e211ee97d8e49a1159ad92bfdb58d6679f731d901d31a09a5b0",
    "07d768856b696d1b0329ce3ee306a3c006040bbd0e1276fcda290e082a04b926",
  ],
  "mc-memory": [
    "34c0f43977037c16364c673e8a3be76bd4a107976a6540ac794d03f7e4cfd38e",
    "0a91f53f3966df1c7b65c011faf364e907b1b09b4009ed80790eb0b0f3acfbb0",
  ],
  "mc-monitor": [
    "f0ecadd2341329ecfc1a5adde0e32aa151ed54fa3b5e1c420920b91cbcb52d48",
    "61bc7bda067664c209ff9de73018820d8a782ce3bf5aa0645b5f8e572d5652d5",
  ],
  "mc-orchestrate": [
    "b9eb5410811ea2064fb54a2890507c7fc99cdf13817d954ffdf17fe91af5573c",
    "2e225908ded6f4806a35ae4aea1bfec32cd1129118f4db052410210c203312bf",
  ],
  "mc-poster": [
    "500e08a54f8aff845e7cc0fa1c8cf07814dd1e3a0ff37558986bd72a5aedaac4",
    "96bcebc8b7ab2bd283976c8e537c8db8b9391135a8de699761b215c48d7b575a",
  ],
  "mc-product": [
    "3e939a916acc05ac9a9004bbbeda5120d75ffd2613e2d2c748b75b3949ab8343",
    "f561948d20b7813cec7e109261faea1543f23d1936f10482b0ce75a6eb67d1d6",
  ],
  "mc-report": [
    "71ed78071a2cd60e9c22b5304e8edec9a3e18f405565aafd15dcaaae6a227306",
    "57542b44825ee7c9349f00e3e691b21b2a431ece292383c3563fd15cc1295f2f",
  ],
  "mc-research": [
    "f887148abab9aba47a055ba43775a731047457a0a3db452b0e91a5870b0ec4c6",
    "26a7680b9d334695d2bed0a2259009840785e57f90e316cf914db3f145a8afdc",
  ],
  "mc-retain": [
    "caf4cf2183ba1566df755f076d8b0d597563e62ba57842036a1ee5577b747011",
    "a80b30d914707eae3c4503db4d6dc741244a4e7e61ffef234d9607b3ad2ac045",
  ],
  "mc-review": [
    "02a8520ab5880895c7301fa8e1bea38794811eb21a86e2b2d6c5245bb9a56f4f",
    "ae208f46120b3bff8478efd08a45f5700fee7de3495fefceec687658c6e0e98c",
  ],
  "mc-selection": [
    "83960b70771ba2d8697b1fa9e82b6e0461c41a73af36907462fe9fc3624e6616",
    "758e0c3345ea5944509475ba546316cb451d5c9e47297dbc28e7ec24d35cec3c",
  ],
  "mc-seo": [
    "1cc238c5b6ec98c3a5f62a6fdff687cb5812e116a1fbc8eaa66de2fd601a6555",
    "ed57780a83ada1c31531f0d8aa677f0c34723b137b02f897f769fa59fde6faa2",
  ],
};

// Compare everything in the skill, including user-added files. No machine/user IDs.
function digest(dir) {
  const hash = createHash("sha256");
  for (const file of readdirSync(dir, { recursive: true }).sort()) {
    const path = join(dir, file);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink() || !(stat.isDirectory() || stat.isFile())) throw Error("Unsupported file: " + path);
    if (file === receipt) continue;
    hash.update(JSON.stringify([file, stat.isDirectory() ? null : stat.size]));
    if (stat.isFile()) hash.update(readFileSync(path));
  }
  return hash.digest("hex");
}

function checkExisting(skill, dir, stagedDir, { force = false } = {}) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return { conflict: false };
  if (stat.isDirectory()) {
    const actual = digest(dir);
    const marker = join(dir, receipt);
    if (lstatSync(marker, { throwIfNoEntry: false })) {
      if (actual === readFileSync(marker, "utf8").trim()) return { conflict: false };
    } else if (
      actual === digest(stagedDir) ||
      actual === digest(join(source, skill)) ||
      LEGACY_MAIN_HASHES[skill]?.includes(actual)
    ) {
      return { conflict: false };
    }
  }
  if (force) return { conflict: true };
  throw Error("Conflicting edition or local edits: " + dir + ". Re-run with --force to back it up and upgrade, or move it aside.");
}

// Bundle referenced methods without installing the entire sibling skill.
function stage(skill, dir) {
  cpSync(join(source, skill), dir, { recursive: true });
  const copied = new Set();
  function rewrite(file) {
    const input = readFileSync(file, "utf8");
    const output = input.replace(/(?:\.\.\/|skills\/)(mc-[\w-]+)\/references\/([\w-]+\.md)/g, (_, id, name) => {
      const target = join(dir, "references", id, name);
      if (!copied.has(target)) {
        copied.add(target);
        mkdirSync(dirname(target), { recursive: true });
        cpSync(join(source, id, "references", name), target, { errorOnExist: true, force: false });
        rewrite(target);
      }
      return relative(dirname(file), target).split(sep).join("/");
    });
    if (input !== output) writeFileSync(file, output);
  }
  for (const file of readdirSync(dir, { recursive: true })) {
    if (file.endsWith(".md")) rewrite(join(dir, file));
  }
}

function run([mode, ...rest]) {
  const force = mode === "install" && rest[0] === "--force";
  const [target, ...names] = force ? rest.slice(1) : rest;
  const skills = [...new Set(names)];
  if (!skills.length || !skills.every(s => /^mc-[a-z0-9-]+$/.test(s))) throw Error("Invalid skill name");
  if (mode === "package" && skills.length === 1) return stage(skills[0], target);
  if (mode !== "install") throw Error("Expected install or package");

  const tmp = mkdtempSync(join(target, ".mc-stage-"));
  const conflicts = new Set();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  const backupRoot = join(target, `.mc-backup-${stamp}`);
  try {
    for (const skill of skills) {
      const dir = join(tmp, skill);
      stage(skill, dir);
      writeFileSync(join(dir, receipt), digest(dir) + "\n");
    }
    for (const skill of skills) {
      const { conflict } = checkExisting(skill, join(target, skill), join(tmp, skill), { force });
      if (conflict) conflicts.add(skill);
    }
    if (conflicts.size) mkdirSync(backupRoot, { recursive: true });
    for (const skill of skills) {
      const dst = join(target, skill);
      const backup = conflicts.has(skill) ? join(backupRoot, skill) : join(tmp, skill + ".previous");
      const existing = lstatSync(dst, { throwIfNoEntry: false });
      if (existing) renameSync(dst, backup);
      try {
        renameSync(join(tmp, skill), dst);
      } catch (err) {
        if (existing) renameSync(backup, dst);
        throw err;
      }
      if (conflicts.has(skill)) console.log("  📦 backed up " + skill + " → " + backup);
      console.log("  ✅ " + skill + " → " + dst);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) {
  try { run(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
