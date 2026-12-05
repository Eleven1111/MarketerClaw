import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Producer skills (livestream scripts, posters, community SOPs, AIGC prompts)
// once recommended practices that mc-review is supposed to block: invented
// "XXX 人下单" counts, "涨回原价" urgency, off-platform diversion in
// 小红书/抖音 comments, AI-generated skincare "after" shots. mc-review only
// catches them after the fact, so the templates themselves must not teach them.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS = join(ROOT, "skills");

import { violations, PRODUCER_RULES } from "../scripts/compliance-scanner.mjs";

function producerSkills() {
  return readdirSync(SKILLS)
    .filter((d) => d.startsWith("mc-") && d !== "mc-review")
    .map((d) => [d, readFileSync(join(SKILLS, d, "SKILL.md"), "utf-8")]);
}

test("no producer skill teaches a practice mc-review blocks", () => {
  const skills = producerSkills();
  assert.equal(skills.length, 24, `expected 24 producer skills, found ${skills.length}`);
  const all = skills.flatMap(([d, text]) => violations(text, PRODUCER_RULES).map((v) => `${d} ${v}`));
  assert.deepEqual(all, []);
});

test("the scanner flags advice and lets prohibitions through", () => {
  assert.equal(violations('· 从众引导："已经 XXX 人下单了，库存还剩 XX"').length, 1);
  assert.equal(violations('· 从众引导："后台显示已经 XXX 人下单了"').length, 0);
  assert.equal(violations('· 从众引导："已经 XXX 人下单了"（不得预估）').length, 1);
  assert.equal(violations('| 限时紧迫型 | 稀缺 | "今晚X点涨回原价" | 大促 |').length, 1);
  assert.equal(violations("- 限时承诺：说恢复原价，下播后就不能同价再卖").length, 1);
  assert.equal(violations("| 小红书直播 | 口播+评论区引导 | 入群 | 3-10% |").length, 1);
  assert.equal(violations("| 小红书直播 | 口播引导加入站内群聊 | 入群 | 3-10% |").length, 0);
  assert.equal(violations("| 评价/晒单 | {X 积分} | 鼓励 UGC |").length, 1);
  assert.equal(violations("| 评价/晒单 | {X 积分} | 不得以好评为条件 |").length, 0);
});
