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

test("异常检测默认前 7 天，可选择同星期比较", async () => {
  const route = load("app/api/tools/route", { "@/lib/task-http": http });
  const csvText = ["date,value", ...Array.from({ length: 9 }, (_, i) =>
    "2026-01-0" + (i + 1) + "," + (i === 0 ? 100 : 10))].join("\n");
  const response = await post(route, { tool: "csv-anomaly", csvText });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).result.window_days, 7);
  const weekly = await post(route, {tool:"csv-anomaly",csvText,params:{seasonalPeriod:7}});
  const {result} = await weekly.json();
  assert.equal(result.seasonal_period,7);
  assert.match(result.warning,/不足/);
  const econ = await post(route, {tool:"unit-econ",params:{returnPct:30,returnShipping:8,scrapPct:30,nonrefundablePaymentPct:100,targetMarginPct:10}});
  const econBody = (await econ.json()).result;
  assert.equal(econBody.cost_breakdown.return_shipping,2.4);
  assert.equal(typeof econBody.net_target_roas, "number");
});

test("营销工具箱风险初筛 Tab 不误植 CSV 周周期复选框，仅查报表异常 Tab 展示", () => {
  const code = fs.readFileSync(path.join(__dirname, "../src/components/layout/marketing-lab-drawer.tsx"), "utf8");
  const js = ts.transpileModule(code, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const renderTab = (initialTab) => {
    const state = [];
    let cursor = 0;
    const overrides = {
      react: {
        useEffect() {},
        useState(initial) {
          const i = cursor++;
          if (!(i in state)) state[i] = initial;
          return [state[i], next => { state[i] = typeof next === "function" ? next(state[i]) : next; }];
        },
      },
      "../report-upload": { ReportUpload: () => null },
      "@/lib/utils": { cn: (...a) => a.filter(Boolean).join(" ") },
    };
    const mod = {};
    Function("exports", "require", js)(mod, id => overrides[id] ?? require(id));
    const walk = (node) => {
      if (Array.isArray(node)) return node.flatMap(walk);
      if (typeof node === "string") return [node];
      if (!node?.props) return [];
      return walk(node.props.children);
    };
    return walk(mod.MarketingLabDrawer({ open: true, initialTab, onClose() {} })).join(" ");
  };
  assert.doesNotMatch(renderTab("compliance"), /对比过去 28 天的同一星期几/);
  assert.match(renderTab("csv"), /对比过去 28 天的同一星期几/);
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

test("搭档中断保留未完成稿，普通稿和三版文案仅在 done 后允许采纳", async () => {
  const code = fs.readFileSync(path.join(__dirname, "../src/components/campaign/agent-console.tsx"), "utf8");
  const js = ts.transpileModule(code, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const draft = "## 方案 A · 场景\n第一段\n## 方案 B · 利益\n第二段\n## 方案 C · 提问\n第三段";
  const event = payload => new TextEncoder().encode("data: " + JSON.stringify(payload) + "\n\n");
  for (const file of ["research.md", "copy.md"]) for (const end of ["error", "abort", "read", "eof", "done"]) {
    const state = [];
    let cursor = 0;
    const overrides = {
      react: {
        useEffect() {},
        useRef: initial => ({ current: initial }),
        useState(initial) {
          const i = cursor++;
          if (!(i in state)) state[i] = initial;
          return [state[i], next => { state[i] = typeof next === "function" ? next(state[i]) : next; }];
        },
      },
      "@/lib/types": { WORKFLOW_STEPS: [{ id: "copy", file: "copy.md" }] },
      "@/lib/copy-variants": load("lib/copy-variants"),
      "@/lib/utils": { cn: () => "" },
      "@/components/layout/app-shell": { useWorkspaceUI: () => ({}) },
    };
    const component = {};
    let finish;
    const stream = new ReadableStream({ start(c) {
      c.enqueue(event({ type: "chunk", text: draft }));
      finish = () => {
        if (end === "read") return c.error(new Error("读取失败"));
        if (end === "abort") return c.error(new DOMException("取消", "AbortError"));
        if (end === "error") c.enqueue(event({ type: "error", message: "引擎失败" }));
        if (end === "done" || end === "error") c.enqueue(event({ type: "done", outputText: draft }));
        c.close();
      };
    } });
    Function("exports", "require", "fetch", js)(component, id => overrides[id] ?? require(id), async () => new Response(stream));
    function render() {
      cursor = 0;
      const tree = component.AgentConsole({ activeFilePath: file, agentStatus: { log: [] } });
      function walk(node) {
        if (Array.isArray(node)) return node.flatMap(walk);
        if (!node?.props) return [node];
        if (typeof node.type === "function") return walk(node.type(node.props));
        return [node, ...walk(node.props.children)];
      }
      return walk(tree);
    }
    const save = node => node?.type === "button" && /保存为草稿/.test(node.props.children);
    const pending = render().find(node => node?.type === "button" && node.props.children === "精简冗余表达，去掉 AI 套话").props.onClick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(render().some(save), false);
    finish();
    await pending;
    const result = render();
    assert.equal(result.some(save), end === "done", file + end);
    if (end !== "done") assert.ok(result.some(text => typeof text === "string" &&
      text.includes("未完成稿件") && text.includes(draft)), file + end);
  }
});
