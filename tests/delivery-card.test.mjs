import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { extractDeliveryCard, renderDeliveryCard } from "../scripts/delivery-card.mjs";
import { SKILLS } from "../scripts/skill-contract.mjs";

const run = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATES = Object.entries(SKILLS).flatMap(([skill, { files }]) =>
  files.map(file => ({ skill, card: renderDeliveryCard(skill, `campaigns/test/${file}`) }))
);

test("every campaign producer supplies at least one delivery card", () => {
  assert.equal(new Set(TEMPLATES.map(({ skill }) => skill)).size, 23);
});

test("each real skill card is extracted whole from the end of a document", () => {
  for (const { skill, card } of TEMPLATES) {
    const doc = `# 产出\n\n正文第一段。\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n${card}\n\n如需展开，说"展开 XX"。\n`;
    assert.equal(extractDeliveryCard(doc), card, `${skill}: card not extracted intact`);
  }
});

test("an example card earlier in the body is skipped in favour of the final card", () => {
  const [{ card: example }, { card: real }] = [TEMPLATES[0], TEMPLATES[TEMPLATES.length - 1]];
  const doc = `# 文档\n下面是示例：\n\n${example}\n\n正文继续，多行内容。\n第二行。\n\n${real}\n`;
  assert.equal(extractDeliveryCard(doc), real);
});

test("returns null when the document has no card", () => {
  assert.equal(extractDeliveryCard("# 文档\n没有交付卡。\n"), null);
  assert.equal(extractDeliveryCard("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n只有一条线"), null);
});

test("check-deliverable.mjs passes a clean document carrying a real skill card", async () => {
  const ws = mkdtempSync(join(tmpdir(), "mc-card-"));
  try {
    const brand = TEMPLATES.find((t) => t.skill === "mc-brand").card.replaceAll("{slug}", "acme-launch");
    const target = join(ws, "brand.md");
    writeFileSync(target, `# 品牌策略\n\n面向细分人群的真实定位阐述。\n\n${brand}\n`);
    const { stdout } = await run("node", [join(ROOT, "scripts", "check-deliverable.mjs"), target], { cwd: ws });
    assert.match(stdout, /\[check-deliverable\] ✓ PASS/);
  } finally {
    rmSync(ws, { recursive: true, force: true });
  }
});
