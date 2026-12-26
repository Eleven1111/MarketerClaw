const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ts = require("typescript");

function load(file, overrides = {}, cwd = path.resolve(__dirname, "..")) {
  const code = fs.readFileSync(path.join(__dirname, "../src", file + ".ts"), "utf8");
  const js = ts.transpileModule(code, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  Function("exports", "require", "process", js)(exports, id => overrides[id] ?? require(id),
    { cwd: () => cwd, env: { MC_API_BASE_URL: "https://stale.example/v1" } });
  return exports;
}

const http = load("lib/task-http", { "./task-queue": {} });
function post(route, body) {
  return route.POST(new Request("http://localhost/api/", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
}

test("跳过中间步骤仍可激活，按顺序完成率和首次激活用时分开显示", async () => {
  const { analyzeActivation } = await import("../../scripts/activation.mjs");
  const { activationSummary } = load("lib/growth");
  const data = analyzeActivation({
    steps: ["注册", "导入", "生成报告"], windowHours: 24, asOf: "2026-01-03T00:00:00Z",
    events: [
      { userId: "a", event: "注册", at: "2026-01-01T00:00:00Z" },
      { userId: "a", event: "生成报告", at: "2026-01-01T00:05:00Z" },
      { userId: "b", event: "注册", at: "2026-01-02T23:00:00Z" },
    ],
  });
  const summary = activationSummary(data);
  assert.match(summary.headline, /激活率 100%/);
  assert.match(summary.lines.join("\n"), /按顺序完成率 0%/);
  assert.match(summary.lines.join("\n"), /首次.*生成报告.*5 分钟/);
  assert.match(activationSummary({ ...data, mature: 0, activationRate: null }).lines.join("\n"), /按顺序完成率 待观察/);
});

test("异常检测始终使用前 7 天", async () => {
  const route = load("app/api/tools/route", { "@/lib/task-http": http });
  const csvText = ["date,value", ...Array.from({ length: 9 }, (_, i) =>
    "2026-01-0" + (i + 1) + "," + (i === 0 ? 100 : 10))].join("\n");
  const response = await post(route, { tool: "csv-anomaly", csvText });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).result.window_days, 7);
});

test("拒绝非法地址和未重填密钥的跨源更新，保持原配置", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-settings-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = load("lib/settings", {}, dir);
  const route = load("app/api/settings/route", { "@/lib/settings": settings, "@/lib/task-http": http });
  const file = path.join(dir, ".env.local");
  const original = "MC_API_BASE_URL=https://local.example/v1\nMC_API_KEY=old-test-key\n";
  fs.writeFileSync(file, original);
  for (const apiBaseUrl of ["", "   ", "http://local.example", "https://local.example:8443", "https://other.example"]) {
    assert.equal((await post(route, { apiBaseUrl, apiKey: " ", apiModel: "changed" })).status, 400);
    assert.equal(fs.readFileSync(file, "utf8"), original);
  }
  for (const apiBaseUrl of [null, "bogus", "https:///example.com", "ftp://example.com", "https://@example.com/v1", "https://user:pass@example.com", "https://example.com?q=1"]) {
    assert.equal((await post(route, { apiBaseUrl, apiKey: "new-test-key" })).status, 400);
    assert.equal(fs.readFileSync(file, "utf8"), original);
  }
  settings.saveEngineSettings({ apiBaseUrl: "https://LOCAL.example:443/v2" });
  assert.equal(settings.readRawEngineConfig().apiKey, "old-test-key");
  const saved = settings.saveEngineSettings({ apiBaseUrl: "", apiKey: "new-test-key" });
  assert.equal(saved.apiBaseUrl, "https://api.openai.com/v1");
  assert.equal(settings.readRawEngineConfig().apiKey, "new-test-key");
});
