const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file) {
  const code = fs.readFileSync(path.join(__dirname, "../src", file + ".ts"), "utf8");
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  Function("exports", js)(exports);
  return exports;
}

const { sources, withMaterial } = load("components/dashboard/materials");
const { goalPrompt } = load("components/dashboard/goal-guides");
const { growthPrompt, localInput } = load("lib/growth");

test("每个资料入口都传入原文和场景要求，清空后不带入旧资料", () => {
  assert.equal(Object.keys(sources).length, 17);
  for (const [id, source] of Object.entries(sources)) {
    const base = ["copy", "poster"].includes(id) ? id : goalPrompt(id, "商家补充说明");
    const text = "订单量 178，复购 32。";
    const prompt = withMaterial(base, source, text);
    assert.ok(prompt.includes(text) && prompt.includes(source[1]) && prompt.startsWith(base));
    assert.equal(withMaterial(base, source, ""), base);
  }
});

test("网页文字、同行证据分别进入对应任务", () => {
  assert.match(growthPrompt("landing", { page: "次日送达" }, false), /次日送达/);
  assert.match(growthPrompt("alternatives", { sources: "甲店不包邮" }, false), /甲店不包邮/);
});

test("本地核对使用完整访谈，激活记录移除表头后保留操作", () => {
  const text = "我想一次导入所有订单。";
  assert.equal(localInput("voice", { text }, true).sources[0].text, text);
  const events = "用户代号,操作名,UTC 时间\nA,注册,2026-01-01T00:00:00Z";
  const input = localInput("activation", { events, steps:"注册,下单", cutoff:"2026-01-03T00:00:00Z" }, false);
  assert.deepEqual(input.events, [{userId:"A",event:"注册",at:"2026-01-01T00:00:00Z"}]);
});
