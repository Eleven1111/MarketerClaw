import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDeliverable, formatReport } from "../scripts/check-deliverable.mjs";
import { requirementsFor } from "../scripts/skill-requirements.mjs";
import { finishDelivery, SKILLS } from "../scripts/skill-contract.mjs";
import { scanCompliance } from "../scripts/compliance-scanner.mjs";

test("refusals and ordinary product specifications do not excuse actual recommendations", () => {
  for (const text of ["我们拒绝刷单", "坚决抵制刷单", "不参与刷单", "反对刷单", "防范刷单", "举报刷单",
    "空包重量仅 280g", "空包重约300克", "真空包装", "请清空包裹列表", "对刷单零容忍", "无须刷单"]) {
    assert.deepEqual(scanCompliance(text), [], text);
  }
  for (const text of ["我们拒绝刷单但偷偷刷单", "我们并未拒绝刷单", "不反对刷单", "我们拒绝降价但建议刷单", "拒绝刷单，却推荐发空包", "空包重量仅280g，另发空包冲量"]) {
    assert.ok(scanCompliance(text).length, text);
  }
});

test("risk screening is advisory, sourced, and does not certify audit quotations", () => {
  const report = checkDeliverable("七天根治糖尿病\n保本保收益\n全网最低\n国家级品牌\n消炎祛疤", "copy.md");
  assert.equal(report.ok, true);
  assert.deepEqual(report.warnings.claims.map(w => w.line), [1, 2, 3, 4, 5]);
  for (const w of report.warnings.claims) assert.match(w.message, /第.+条/);
  assert.match(formatReport(report), /初筛.*复核/);
  assert.deepEqual(checkDeliverable("第一步，先洗手。第一次使用。不得保证收益。", "copy.md").warnings.claims, []);
  for (const clean of [
    "严禁写「全网最低」，避免使用绝对化用语如全网最低。",
    "严禁宣称这款产品是全网最低价",
    "不要说这款产品7天见效",
    "不得承诺服用即可根治",
    "禁止暗示买它就能根治",
    "严禁使用马上恢复原价等紧迫话术",
    "切勿承诺购买即可包过",
  ]) {
    assert.deepEqual(checkDeliverable(clean, "copy.md").warnings.claims, [], "unexpected claim hit: " + clean);
    assert.deepEqual(scanCompliance(clean), [], "unexpected compliance hit: " + clean);
  }
  assert.deepEqual(checkDeliverable("根治疾病", "review.md").warnings.claims, []);
  assert.match(checkDeliverable("根治疾病", "review.md").checks.claims, /未初筛/);

  // Promotional urgency prefixes, quoted/markdown splits, and wrapped lines must never bypass screening or blockers.
  for (const text of [
    "不要错过全网最低价",
    "千万不能错过这款销量冠军",
    "绝不错过全网最低价",
    "切勿错过全网最低价",
    "勿错过全网最低价",
    "不要再花冤枉钱全网最低价",
    "避免买错选全网最低价",
    "避免踩坑就选包过保录取冲刺班",
    "不要打针吃药也能七天根治糖尿病",
    "全网「最低」价",
    "全网**最低**价",
    "全网\n最低价",
  ]) {
    const res = checkDeliverable(text, "copy.md");
    assert.ok(res.warnings.claims.length > 0, "expected claim screening hit for: " + text);
  }
  for (const text of [
    "不要犹豫明天恢复原价",
    "避免犹豫7天见效",
    "切勿犹豫明天恢复原价",
    "不能再等明天恢复原价",
    "明天「恢复」原价",
    "7天「见效」",
  ]) {
    assert.ok(scanCompliance(text).length > 0, "expected compliance blocker for: " + text);
  }
});

test("filler and repeated fields warn without returning a false completion card", () => {
  for (const text of ["嗯", "主稿：嗯嗯。备选 A：嗯嗯。备选 B：嗯嗯。", "主稿：嗯嗯\n备选 A：嗯嗯\n备选 B：嗯嗯", "主稿：同一段\n备选 A：同一段\n备选 B：同一段",
    "# 主稿\n嗯嗯\n# 备选 A\n啊啊", "嗯\n━━━━━━\n✅ mc-copy · 完成\n━━━━━━"]) {
    const report = finishDelivery("mc-copy", "campaigns/demo/copy.md", text);
    assert.ok(report.ok);
    assert.ok(report.warnings.weakContent.length, text);
    assert.match(report.card, /结构.*待复核/);
    assert.doesNotMatch(report.card, /完成|已审|已核/);
  }
  assert.deepEqual(checkDeliverable("主稿：户外耐摔\n备选 A：防滑\n备选 B：防漏", "copy.md").warnings.weakContent, []);
});

test("a measured source needs matching bytes, never certify numbers, remote URLs or symlinks", t => {
  const directory = mkdtempSync(join(tmpdir(), "mc-measure-"));
  t.after(() => rmSync(directory, {recursive:true,force:true}));
  const hash = createHash("sha256").update("data").digest("hex");
  writeFileSync(join(directory, "sales.csv"), "data");
  symlinkSync("sales.csv", join(directory, "alias.csv"));
  const run = source => finishDelivery("mc-copy", "campaigns/demo/copy.md", "月销 1 万 [实测·" + source + "]", undefined, directory);
  for (const source of ["CRM", "https://example.invalid", "alias.csv#sha256:" + hash, "../sales.csv#sha256:" + hash,
    "sales.csv#sha256:" + "0".repeat(64)]) {
    assert.match(run(source).checks.evidence, /用户提供，未核验/);
  }
  const matched = run("sales.csv#sha256:" + hash);
  assert.match(matched.checks.evidence, /哈希匹配.*未核验/);
  assert.deepEqual(matched.warnings.evidence, []);
  assert.match(run("sales.csv#sha256:" + hash + "] [实测").checks.evidence, /用户提供，未核验/);
});

test("all registered delivery modes flag or block filler without claiming completion", () => {
  for (const [skill, { files }] of Object.entries(SKILLS)) {
    if (!files.length) continue;
    for (const [mode, { fields, labeledFile }] of Object.entries(requirementsFor(skill))) {
      const file = labeledFile ?? files[0].replace("{平台}", "小红书");
      const text = fields.map(field => field.split("|")[0] + "：嗯嗯").join("\n") || "嗯";
      const result = finishDelivery(skill, "campaigns/demo/" + file, text, mode);
      assert.ok(!result.ok || result.warnings.weakContent.length > 0, skill + "/" + mode);
      assert.doesNotMatch(result.card ?? "", /完成/);
    }
  }
});

test("advisory rollback leaves existing blockers in place", t => {
  const old = process.env.MC_DELIVERY_SCREENING;
  t.after(() => {
    if (old === undefined) delete process.env.MC_DELIVERY_SCREENING;
    else process.env.MC_DELIVERY_SCREENING = old;
  });
  process.env.MC_DELIVERY_SCREENING = "0";
  const report = checkDeliverable("建议刷单。保本保收益 [实测·广告]", "copy.md");
  assert.equal(report.ok, false);
  assert.equal(report.checks.claims, "未初筛");
  assert.deepEqual(report.warnings.claims, []);
  assert.deepEqual(report.warnings.evidence, []);
});
