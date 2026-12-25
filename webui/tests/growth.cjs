// Run with node tests/growth.cjs. No server, model or campaign workspace required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

async function run() {
  const file = path.resolve(__dirname, "../src/app/api/growth/route.ts");
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modules = new Map();
  for (const name of ["activation", "pricing-experiment", "voice-evidence", "skill-requirements"]) {
    const script = path.resolve(__dirname, "../../scripts", name + ".mjs");
    modules.set(script, await import(script));
  }
  const taskHttpFile = path.resolve(__dirname, "../src/lib/task-http.ts");
  const taskHttpJs = ts.transpileModule(fs.readFileSync(taskHttpFile, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const taskHttpMod = {};
  Function("exports", "require", taskHttpJs)(taskHttpMod, id => id === "./task-queue" ? { taskQueue: () => ({}) } : require(id));
  const route = {};
  Function("exports", "require", js)(route, id => id === "@/lib/task-http" ? taskHttpMod : (modules.get(path.resolve(path.dirname(file), id)) ?? require(id)));
  async function post(data, status = 200) {
    const body = typeof data === "string" ? data : JSON.stringify(data);
    const response = await route.POST(new Request("http://localhost/api/growth", {
      method: "POST", headers: { "content-type": "application/json" }, body,
    }));
    assert.equal(response.status, status);
    const parsed = await response.json();
    if (status === 200) return parsed.result;
    assert.deepEqual(Object.keys(parsed), ["error"]);
    assert.ok(parsed.error && !parsed.error.includes("private-plan"));
    return parsed.error;
  }

  const activation = await post({ mode: "activation", input: {
    asOf: "2026-01-02T00:00:00Z", windowHours: 24, steps: ["注册", "使用"],
    events: [
      { userId: "a", event: "注册", at: "2026-01-01T00:00:00Z" },
      { userId: "a", event: "使用", at: "2026-01-01T00:05:00Z" },
    ],
  } });
  assert.equal(activation.medianMinutesToValue, 5);
  const arm = { n: 100, target: 100, buyers: 20, revenue: 2000, refunds: 0, variableCost: 0, mature: true };
  const pricing = { unit: "user", randomized: true, guardrailsPassed: true,
    control: { ...arm, plan: "A" }, variant: { ...arm, plan: "B", revenue: 2500 } };
  assert.equal((await post({ mode: "pricing", input: pricing })).deltaPerUnit, 5);
  pricing.variant = { ...arm, plan: "private-plan", refunds: 3000 };
  await post({ mode: "pricing", input: pricing }, 422);

  const voice = { sources: [{ id: "a", text: "价格高", redacted: true }], entries: [{ source: "a", quote: "价格高" }] };
  assert.equal((await post({ mode: "voice", input: voice })).records[0].原话, "价格高");
  voice.sources[0].redacted = false;
  assert.match(await post({ mode: "voice", input: voice }, 422), /脱敏/);

  const pilot = { started: 20, completed: 15, optedIn: 10, qualified: 5, cost: 100, cap: 30, mature: true, costsComplete: true };
  assert.equal((await post({ mode: "free-tool", input: pilot })).costPerQualified, 20);
  await post({ mode: "free-tool", input: { ...pilot, qualified: 11 } }, 422);
  await post({ mode: "activation", input: {} }, 422);
  await post({ mode: "constructor", input: {} }, 400);
  await post({ mode: "activation", input: [] }, 400);
  await post(null, 400);
  await post("{", 400);
  await post({ mode: "free-tool", input: pilot, extra: "字".repeat(90000) }, 413);
  const ui = {};
  const source = fs.readFileSync(path.resolve(__dirname, "../src/lib/growth.ts"), "utf8");
  Function("exports",ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(ui);
  const {dispatchRequest} = await import("../../scripts/skill-registry.mjs");
  assert.equal(Object.keys(ui.guides).length, 6);
  for (const [mode, guide] of Object.entries(ui.guides)) {
    const values = Object.fromEntries(guide.fields.map(([key,,value]) => [key,value]));
    const route = dispatchRequest(ui.growthPrompt(mode,values,true));
    assert.equal(route.skill,guide.skill);
    assert.equal(route.mode,mode);
    if (["landing","alternatives"].includes(mode)) continue;
    const result = await post({mode,input:ui.localInput(mode,values,true)});
    if (mode === "activation") assert.equal(result.activationRate,0.5);
    if (mode === "voice") assert.equal(result.records[0].原话,values.quote);
    if (mode === "pricing") assert.equal(result.deltaPerUnit,-300);
    if (mode === "free-tool") assert.equal(result.costPerQualified,15000);
  }
  console.log("Growth API checks passed");
}

run().catch(error => { console.error(error); process.exitCode = 1; });
