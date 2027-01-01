import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { referenceFiles, checkReference, selectRecords, MAX_AGE_DAYS } from "../scripts/check-compliance-refs.mjs";

const cli = fileURLToPath(new URL("../scripts/check-compliance-refs.mjs", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const fixture = {
  last_verified: "2026-09-25",
  records: [
    { subject: "Discount", fields: { rule: "Price comparison [1]" }, sources: [1] },
    { subject: "Consent", fields: { rule: "Consent disclosure [2]" }, sources: [2] },
  ],
  sources: {
    1: { title: "Price directive", url: "https://example.org/price" },
    2: { title: "Privacy", url: "https://example.org/privacy" },
  },
};

test("all supported jurisdictions and dated platform catalogs have usable cited records", () => {
  const files = referenceFiles();
  const ids = files.map((ref) => ref.skill + "/" + ref.topic);
  const review = ["ai-content", "compliance-cn", "compliance-eu", "compliance-jp-kr", "compliance-sea", "compliance-uk", "compliance-us", "sensitive-categories"];
  for (const topic of review) assert.ok(ids.includes("mc-review/" + topic), topic);
  for (const id of ["mc-aigc/aigc-models-2026", "mc-geo/geo-engines-2026", "mc-content/platform-specs-2026", "mc-kol/kol-platforms-2026"]) assert.ok(ids.includes(id), id);
  for (const ref of files) {
    const doc = JSON.parse(readFileSync(ref.filePath, "utf8"));
    assert.deepEqual(checkReference(doc).errors, [], ref.topic);
  }
});

test("a missing field, date, URL or source association fails the check", () => {
  assert.deepEqual(checkReference(fixture).errors, []);
  const cases = [
    [d => { delete d.last_verified; }, /last_verified/],
    [d => { d.last_verified = "2026-02-30"; }, /last_verified/],
    [d => { d.records = []; }, /nonempty records/],
    [d => { d.records[0].fields = {}; }, /subject or fields/],
    [d => { d.records[0].sources = []; }, /missing sources/],
    [d => { d.records[0].sources = [17]; }, /unknown source 17/],
    [d => { delete d.sources[1]; }, /unknown source 1/],
    [d => { d.records[0].fields.rule += " [2]"; }, /unlinked inline source 2/],
    [d => { d.sources[2].url = "mailto:someone@example.org"; }, /HTTP\(S\) URL/],
    [d => { d.records.pop(); }, /source 2: never cited/],
  ];
  for (const [mutate, error] of cases) {
    const doc = structuredClone(fixture);
    mutate(doc);
    assert.match(checkReference(doc).errors.join("\n"), error);
  }
});

test("freshness checks the exact day boundary, invalid dates and timezone slack", () => {
  const check = (today) => checkReference(fixture, { freshness: true, today });
  assert.equal(check("2027-03-24").ageDays, MAX_AGE_DAYS);
  assert.deepEqual(check("2027-03-24").errors, []);
  assert.match(check("2027-03-25").errors.join(), /days old/);
  assert.deepEqual(check("2026-09-24").errors, []);
  assert.match(check("2026-09-23").errors.join(), /future/);
  assert.match(check("2026-02-30").errors.join(), /evaluation date/);
  assert.deepEqual(checkReference(fixture, { today: "2030-01-01" }).errors, []);
});

test("a targeted lookup includes only the matching rules and supporting sources", () => {
  assert.deepEqual(selectRecords(fixture, "PRICE"), {
    ...fixture, records: [fixture.records[0]], sources: { 1: fixture.sources[1] },
  });
  assert.deepEqual(selectRecords(fixture, "unknown").records, []);
  const list = run("--list", "mc-content");
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(JSON.parse(list.stdout), ["mc-content/platform-specs-2026"]);
  const row = run("--show", "mc-review/compliance-eu", "--match", "Green Claims Directive");
  assert.equal(row.status, 0, row.stderr);
  const result = JSON.parse(row.stdout);
  assert.equal(result.records.length, 1);
  assert.match(result.records[0].fields["说明"], /提案/);
  assert.equal(Object.keys(result.sources).length, 1);
  assert.ok(result.sources[result.records[0].sources[0]].url.startsWith("https://www.europarl."));
  assert.ok(Array.isArray(result.freshness.errors));
  assert.notEqual(run("--show", "../../private").status, 0);
});

test("cross-border review selects only relevant jurisdictions and explicit special cases", () => {
  const lookup = run("--for-review", "EU,JP,KR", "--ai", "--sensitive");
  assert.equal(lookup.status, 0, lookup.stderr);
  assert.deepEqual(JSON.parse(lookup.stdout), [
    "mc-review/compliance-eu", "mc-review/compliance-jp-kr",
    "mc-review/ai-content", "mc-review/sensitive-categories",
  ]);
  assert.deepEqual(JSON.parse(run("--for-review", "cn").stdout), ["mc-review/compliance-cn"]);
  for (const market of ["uncovered", "cn,", "__proto__"]) assert.notEqual(run("--for-review", market).status, 0);
});

test("a standalone skill package can query its own catalog and reports missing regional data", (t) => {
  const unpacked = mkdtempSync(join(tmpdir(), "mc-review-package-"));
  t.after(() => rmSync(unpacked, { recursive: true, force: true }));
  const root = join(unpacked, "mc-review");
  mkdirSync(join(root, "scripts"), { recursive: true });
  mkdirSync(join(root, "data"));
  writeFileSync(join(root, "SKILL.md"), "---\nname: mc-review\n---\n");
  copyFileSync(cli, join(root, "scripts", "check-compliance-refs.mjs"));
  writeFileSync(join(root, "data", "compliance-us.json"), JSON.stringify(fixture));
  const query = (...args) => spawnSync(process.execPath, [join(root, "scripts", "check-compliance-refs.mjs"), ...args], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(query("--list").stdout), ["mc-review/compliance-us"]);
  assert.equal(query("--show", "mc-review/compliance-us").status, 0);
  const missing = query("--for-review", "cn");
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /missing installed reference: mc-review\/compliance-cn/);
});

test("AI catalog applies editorial policy only to matching, explicitly classified assets", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mc-ai-asset-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "asset.json");
  const assess = (asset) => {
    writeFileSync(path, JSON.stringify(asset));
    return run("--assess-ai", path);
  };
  const asset = { generated: true, visibleLabel: true, presentsSyntheticCustomerAsReal: false, syntheticEfficacyComparison: false, syntheticPublicFigureEndorsement: false };
  assert.deepEqual(JSON.parse(assess(asset).stdout).findings, []);
  assert.equal(assess({ generated: false }).status, 0);
  const gaps = assess({ generated: true });
  assert.notEqual(gaps.status, 0);
  assert.match(gaps.stderr, /visibleLabel/);
  for (const [field, value, expected] of [
    ["visibleLabel", false, "visible-label"], ["presentsSyntheticCustomerAsReal", true, "fictional-customer"],
    ["syntheticEfficacyComparison", true, "efficacy-before-after"], ["syntheticPublicFigureEndorsement", true, "public-figure-endorsement"],
  ]) {
    const result = assess({ ...asset, [field]: value });
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.basis, "MarketerClaw product policy");
    assert.deepEqual(report.findings.map(f => [f.id, f.severity]), [[expected, "block"]]);
    for (const source of report.findings[0].sources) assert.ok(report.sources[source].url);
  }
});

test("commerce eligibility, feed data and editing capabilities can be retrieved selectively", () => {
  const select = (id, term) => {
    const result = run("--show", id, "--match", term);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).records[0].fields;
  };
  const geo = "mc-geo/geo-engines-2026";
  const acp = select(geo, "SKU");
  assert.deepEqual(acp["商品Feed准备项"], ["准确价格","实时库存","SKU 变体","退换政策"]);
  assert.deepEqual(acp["建议JSON-LD"], ["Product","AggregateRating"]);
  assert.match(acp["结账范围"], /商户自有结账页.*部分合作方.*不代表获得结账资格/);
  assert.match(acp["接入评估"][0], /Shopify Catalog/);
  assert.match(select(geo, "Merchant Program")["能力"], /站内一键购/);
  const models = "mc-aigc/aigc-models-2026";
  assert.ok(select(models, "局部编辑")["能力"].includes("图生图上下文一致性"));
  const omni = select(models, "首尾帧转场")["能力"];
  assert.ok(omni.includes("原生音频重生") && omni.includes("视频参考编辑"));
});
