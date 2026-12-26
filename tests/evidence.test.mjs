import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { evaluateEvidence } from "../scripts/evidence.mjs";

const sources = [
  { id: "orders", origin: "storefront-orders", locator: "exports/november.csv" },
  { id: "panel", origin: "buyer-panel", locator: "interviews/november.csv" },
];
const demand = {
  id: "demand", metric: "competitor-sales", kind: "estimated",
  observations: [{ source: "orders", value: 100 }, { source: "panel", value: 120 }],
};
const projection = { id: "projection", metric: "other", value: 150 };
const table = { defaultKind: "inferred", sources, rows: [projection, demand] };

test("row override requires registered observations and conflicting counts become a range", () => {
  const result = evaluateEvidence(table);
  assert.equal(result.defaultKind, "inferred");
  assert.deepEqual(result.sources, sources);
  assert.deepEqual(result.rows, [
    { id: "projection", metric: "other", kind: "inferred", sources: [], value: 150 },
    { id: "demand", metric: "competitor-sales", kind: "estimated", sources: ["orders", "panel"], range: [100, 120] },
  ]);
  assert.ok(!Object.hasOwn(result.rows[1], "value"));
  const exact = { ...demand, kind: "measured", observations: [{ source: "orders", value: 0 }, { source: "panel", value: 0 }] };
  assert.equal(evaluateEvidence({ ...table, rows: [exact] }).rows[0].value, 0);
});

test("two copies, publications from one origin, and missing sources cannot corroborate a critical number", () => {
  for (const extra of [
    { ...sources[0], id: "panel" },
    { ...sources[1], origin: "Storefront-Orders" },
    { ...sources[1], locator: sources[0].locator },
  ]) assert.throws(() => evaluateEvidence({ ...table, sources: [sources[0], extra] }));
  for (const metric of ["market-size", "competitor-sales", "keyword-volume"]) {
    const row = { ...demand, metric, observations: [{ source: "orders", value: 10 }] };
    assert.throws(() => evaluateEvidence({ ...table, rows: [row] }), /independent/);
    assert.throws(() => evaluateEvidence({ ...table, rows: [{ ...projection, metric }] }), /independent/);
  }
  for (const source of ["unknown", "__proto__", "constructor", ""]) {
    const row = { ...demand, observations: [{ source, value: 10 }] };
    assert.throws(() => evaluateEvidence({ ...table, rows: [row] }), /source/i);
  }
});

test("only evidence linked to the recommendation counts towards its decision", () => {
  for (const use of ["pricing", "ranking", "traffic-forecast", "budget"]) {
    const decision = { use, rows: ["projection"] };
    assert.throws(() => evaluateEvidence({ ...table, decisions: [decision] }), /inferred/);
    assert.doesNotThrow(() => evaluateEvidence({ ...table, decisions: [{ use, rows: ["projection", "demand"] }] }));
    for (const rows of [[], ["demand", "typo"]]) {
      assert.throws(() => evaluateEvidence({ ...table, decisions: [{ use, rows }] }));
    }
  }
  assert.doesNotThrow(() => evaluateEvidence({ ...table, decisions: [{ use: "directional", rows: ["projection"] }] }));
  assert.throws(() => evaluateEvidence({ ...table, decisions: [{ use: "budegt", rows: ["projection"] }] }));
});

test("observations, estimate overrides, source IDs and row IDs reject ambiguous or fabricated input structures", () => {
  for (const patch of [
    { defaultKind: "unknown" },
    { sources: [sources[0], { ...sources[1], id: "orders" }] },
    { sources: [{ ...sources[0], locator: "" }, sources[1]] },
    { rows: [demand, demand] },
    { rows: [{ ...projection, kind: "measured" }] },
    { rows: [{ ...projection, observations: demand.observations }] },
    { rows: [{ ...demand, value: 110 }] },
    { rows: [{ ...demand, observations: [{ source: "orders", value: NaN }] }] },
    { rows: [{ ...demand, observations: [{ source: "orders", value: "100" }] }] },
    { rows: [{ ...demand, observations: [{ source: "orders", value: 1 }, { source: "orders", value: 2 }] }] },
  ]) assert.throws(() => evaluateEvidence({ ...table, ...patch }));
});

test("installed CLI provides a working example and rejects an inference-only budget via stdin", () => {
  const path = fileURLToPath(new URL("../scripts/evidence.mjs", import.meta.url));
  const run = (args, data) => spawnSync(process.execPath, [path, ...args], { input: data, encoding: "utf8" });
  const example = run(["--example"]);
  assert.equal(example.status, 0, example.stderr);
  const good = run(["-"], example.stdout);
  assert.equal(good.status, 0, good.stderr);
  assert.ok(JSON.parse(good.stdout).rows.length);
  const bad = run(["-"], JSON.stringify({ ...table, decisions: [{ use: "budget", rows: ["projection"] }] }));
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /inferred/);
});

test("confidence-enabled skills expose the evidence CLI and unstructured legacy outputs still pass", async () => {
  const { skillContract, finishDelivery } = await import("../scripts/skill-contract.mjs");
  assert.deepEqual(skillContract("mc-research").evidence, ["evidence.mjs", "<evidence.json>"]);
  assert.equal(finishDelivery("mc-research", "campaigns/demo/research.md", "旧版正文含机会说明").ok, true);
  assert.deepEqual(evaluateEvidence({ sources: [], rows: [projection] }).rows[0].sources, []);
});
