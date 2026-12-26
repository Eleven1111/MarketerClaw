import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkRequiredFields,
  schemaFor,
  REQUIRED_FIELDS,
} from "../scripts/check-required-fields.mjs";

test("reports every missing section for strategy.md", () => {
  const w = checkRequiredFields("# 策略\n\n## 核心传播主张\n轻养不苦。\n", "strategy.md");
  const missing = w.map((x) => x.field);
  assert.deepEqual(missing, ["信息屋", "竞品差异化", "阶段节奏", "预算分配"]);
});

test("passes a complete strategy.md", () => {
  const complete = REQUIRED_FIELDS["strategy.md"].fields
    .map((f) => `## ${f}\n内容\n`)
    .join("\n");
  assert.deepEqual(checkRequiredFields(complete, "strategy.md"), []);
});

test("a template inside a fenced block does not satisfy the check", () => {
  const content = ["# 策略", "", "```markdown", "## 核心传播主张", "## 信息屋", "```", ""].join("\n");
  const missing = checkRequiredFields(content, "strategy.md").map((x) => x.field);
  assert.ok(missing.includes("核心传播主张"), "fenced template must not count as present");
  assert.equal(missing.length, REQUIRED_FIELDS["strategy.md"].fields.length);
});

test("brief.md uses its own field list", () => {
  const w = checkRequiredFields("## 基本信息\n## 人群\n", "brief.md");
  assert.deepEqual(w.map((x) => x.field), ["品牌", "阵地", "竞品", "风险边界", "交付要求"]);
});

test("files with no declared schema are skipped", () => {
  assert.deepEqual(checkRequiredFields("任意内容", "seo.md"), []);
  assert.equal(schemaFor("seo.md"), null);
});

test("schema resolves by basename, not full path", () => {
  assert.notEqual(schemaFor("campaigns/foo/strategy.md"), null);
});

test("strategy separates numbered sections and maps table values to headers", () => {
  const fields = REQUIRED_FIELDS["strategy.md"].fields;
  const empty = [...fields,"附录"].map((name,i) => "## " + (i+1) + ". " + name).join("\n");
  assert.equal(checkRequiredFields(empty, "strategy.md").length, 5);
  const table = "|" + fields.join("|") + "|\n|---|---|---|---|---|\n|省时间|一键导入|支持离线|先试用|不投放|";
  assert.deepEqual(checkRequiredFields(table, "strategy.md"), []);
  assert.deepEqual(checkRequiredFields(table.replace("支持离线","待填"),"strategy.md").map(x=>x.field), ["竞品差异化"]);
  const richHeadings = [
    "**核心传播主张**　3秒速溶冷萃咖啡",
    "## 信息屋｜一张登机牌支持三个决定",
    "### 顶层承诺",
    "零糖零脂常温保存",
    "## 三、竞品差异化",
    "横向字段对比",
    "## 阶段节奏与渠道",
    "第 1–3 天试读，第 4–10 天首发",
    "## 预算分配与复盘",
    "零新增现金支出",
  ].join("\n");
  assert.deepEqual(checkRequiredFields(richHeadings, "strategy.md"), []);
  const asciiPipes = [
    "**核心传播主张**：省时 | 省力",
    "## 信息屋 | 三个核心决定",
    "清晰对比",
    "## 竞品差异化",
    "字段对齐",
    "## 阶段节奏",
    "两周试运行",
    "## 预算分配",
    "自然流量",
  ].join("\n");
  assert.deepEqual(checkRequiredFields(asciiPipes, "strategy.md"), []);
  const verticalUnfilled = [
    "| 模块 | 内容 |",
    "|---|---|",
    "| 核心传播主张 | 待填 |",
    "| 备注说明 | 本表待评审 |",
    "| 信息屋 | 一键导入 |",
    "| 竞品差异化 | 离线可用 |",
    "| 阶段节奏 | 先测后投 |",
    "| 预算分配 | 零付费 |",
  ].join("\n");
  assert.deepEqual(checkRequiredFields(verticalUnfilled, "strategy.md").map(x => x.field), ["核心传播主张"]);
});
