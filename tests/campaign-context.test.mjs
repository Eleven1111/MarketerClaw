import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { campaignContext } from "../scripts/campaign-context.mjs";
import { REQUIRED_FIELDS, renderBlankBrief } from "../scripts/check-required-fields.mjs";

test("campaign context preserves caller slugs and selects existing relevant upstream files", t => {
  const workspace = mkdtempSync(join(tmpdir(), "mc-campaign-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const dir = "campaigns/Tea_Launch.2";
  mkdirSync(join(workspace, dir, "content"), { recursive: true });
  for (const file of ["brand.md", "content/小红书.md", "content/抖音.md", "copy.md", "unrelated.md"]) writeFileSync(join(workspace, dir, file), "draft");
  const context = campaignContext("mc-copy", { workspace, slug: "Tea_Launch.2", brand: "other", platform: "小红书" });
  assert.equal(context.slug, "Tea_Launch.2");
  assert.deepEqual(context.upstream, [dir + "/brand.md", dir + "/content/小红书.md"]);
  assert.deepEqual(context.destinations, [dir + "/copy.md"]);
});

test("a direct call derives its slug or falls back to a date without creating files", t => {
  const workspace = mkdtempSync(join(tmpdir(), "mc-direct-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const derived = campaignContext("mc-content", { workspace, brand: "Tea Time", scenario: "上新", market: "CN", platform: "小红书" });
  assert.deepEqual(derived.destinations, ["campaigns/tea-time-上新-cn/content/小红书.md"]);
  const fallback = campaignContext("mc-poster", { workspace, date: "2026-01-09" });
  assert.equal(fallback.slug, "campaign-20260109");
  assert.deepEqual(fallback.destinations, ["campaigns/campaign-20260109/poster.md", "campaigns/campaign-20260109/poster.html"]);
  assert.deepEqual(fallback.upstream, []);
  assert.ok(!existsSync(join(workspace, "campaigns")));
  assert.throws(() => campaignContext("mc-copy", { workspace, date: "2026-02-30" }), /date/i);
});

test("user-provided components and existing directory links cannot redirect selection", t => {
  const workspace = mkdtempSync(join(tmpdir(), "mc-boundary-"));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const call = opts => campaignContext("mc-content", { workspace, slug: "safe", platform: "小红书", ...opts });
  for (const slug of ["..", "../other", "a/b", "a\\b", ".git"]) assert.throws(() => call({ slug }));
  assert.throws(() => call({ platform: "../copy" }));
  assert.throws(() => call({ output: "review.md" }));
  assert.throws(() => call({ platform: undefined }), /platform/i);
  mkdirSync(join(workspace, "campaigns/safe"), { recursive: true });
  symlinkSync(workspace, join(workspace, "campaigns/safe/content"), "dir");
  assert.throws(() => call({}), /link/i);
});

test("the generated blank brief follows the shared schema and is available as plain Markdown on stdout", () => {
  const form = renderBlankBrief();
  assert.deepEqual([...form.matchAll(/^## (.+)$/gm)].map(m => m[1]), REQUIRED_FIELDS["brief.md"].fields);
  for (const field of ["产品/服务", "KPI", "竞品 | 阵地", "表达禁区"]) assert.ok(form.includes(field));
  const cli = fileURLToPath(new URL("../scripts/skill-contract.mjs", import.meta.url));
  assert.equal(execFileSync(process.execPath, [cli, "--brief-template"], { encoding: "utf8" }), form);
  const context = JSON.parse(execFileSync(process.execPath, [cli, "--context", "mc-brand", "--slug", "E2E", "--output", "storyteller.md"], { cwd: tmpdir(), encoding: "utf8" }));
  assert.deepEqual(context.destinations, ["campaigns/E2E/storyteller.md"]);
});
