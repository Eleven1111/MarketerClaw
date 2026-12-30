#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { isMain } from "./is-main.mjs";

const kinds = ["measured", "estimated", "inferred"];
const criticalMetrics = ["market-size", "competitor-sales", "keyword-volume"];
const decisionUses = ["directional", "pricing", "ranking", "traffic-forecast", "budget"];

function text(value, label) {
  if (typeof value !== "string" || !value.trim()) throw Error("Expected nonempty " + label);
  return value.trim();
}

function array(value, label) {
  if (!Array.isArray(value)) throw Error("Expected an array of " + label);
  return value;
}

function choice(value, allowed, label) {
  if (!allowed.includes(value)) throw Error("Invalid " + label + "; expected one of " + allowed.join(", "));
  return value;
}

function number(value) {
  if (!Number.isFinite(value)) throw Error("Expected a finite numeric observation");
  return value;
}

function fields(record, allowed, label) {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw Error("Expected " + label + " object");
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) throw Error("Unexpected " + label + " field: " + key);
  }
}

function sourceIndex(sources) {
  const byId = new Map();
  const locators = new Set();
  for (const source of array(sources, "sources")) {
    fields(source, ["id", "origin", "locator"], "source");
    const id = text(source.id, "source ID");
    const locator = text(source.locator, "source locator");
    const origin = text(source.origin, "originating dataset or publisher").toLowerCase();
    if (byId.has(id)) throw Error("Duplicate source ID: " + id);
    if (locators.has(locator)) throw Error("Repeated source locator: " + locator);
    byId.set(id, origin);
    locators.add(locator);
  }
  return byId;
}

// One row describes comparable numeric observations for one quantity/period/unit.
// Origin IDs reflect declared shared data lineage; their independence requires review.
function evaluateRow(row, defaultKind, sources) {
  fields(row, ["id", "metric", "kind", "value", "observations"], "row");
  const id = text(row.id, "row ID");
  const metric = choice(row.metric, ["other", ...criticalMetrics], "metric");
  const kind = choice(Object.hasOwn(row, "kind") ? row.kind : defaultKind, kinds, "evidence kind");
  const base = { id, metric, kind };
  if (kind === "inferred") {
    if (Object.hasOwn(row, "observations")) throw Error(id + ": use a point value for an inference");
    if (criticalMetrics.includes(metric)) throw Error(id + ": critical metric requires two independent sources");
    return { ...base, sources: [], value: number(row.value) };
  }
  if (Object.hasOwn(row, "value")) throw Error(id + ": omit point value; the observations determine the result");
  const seen = new Set();
  const origins = new Set();
  let low = Infinity;
  let high = -Infinity;
  for (const obs of array(row.observations, "observations")) {
    fields(obs, ["source", "value"], "observation");
    const source = text(obs.source, "observation source ID");
    if (!sources.has(source)) throw Error(id + ": unknown source " + source);
    if (seen.has(source)) throw Error(id + ": repeated source " + source);
    const value = number(obs.value);
    seen.add(source);
    origins.add(sources.get(source));
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (!seen.size) throw Error(id + ": measured and estimated rows require sourced observations");
  if (criticalMetrics.includes(metric) && origins.size < 2) throw Error(id + ": critical metric requires two independent sources");
  return { ...base, sources: [...seen], ...(low === high ? { value: low } : { range: [low, high] }) };
}

export function evaluateEvidence(table) {
  fields(table, ["defaultKind", "sources", "rows", "decisions"], "table");
  const defaultKind = choice(Object.hasOwn(table, "defaultKind") ? table.defaultKind : "inferred", kinds, "defaultKind");
  const sources = sourceIndex(table.sources);
  const rows = array(table.rows, "rows").map(row => evaluateRow(row, defaultKind, sources));
  const byId = new Map(rows.map(row => [row.id, row]));
  if (byId.size !== rows.length) throw Error("Duplicate evidence row ID");
  const decisions = Object.hasOwn(table, "decisions") ? array(table.decisions, "decisions") : [];
  for (const decision of decisions) {
    fields(decision, ["use", "rows"], "decision");
    if (decision.use === "market-entry") throw Error("Invalid decision use: put market-entry in claims[].use, not decisions[].use");
    const use = choice(decision.use, decisionUses, "decision use");
    const linked = array(decision.rows, "supporting row IDs").map(id => {
      if (!byId.has(id)) throw Error("Unknown decision evidence row: " + id);
      return byId.get(id);
    });
    if (!linked.length) throw Error(use + ": at least one supporting row is required");
    if (use !== "directional" && linked.every(row => row.kind === "inferred")) {
      throw Error(use + ": inferred evidence alone cannot support this decision");
    }
  }
  return { defaultKind, sources: table.sources, rows, decisions };
}

const example = {
  defaultKind: "inferred",
  sources: [
    { id: "orders", origin: "merchant-orders", locator: "orders.csv" },
    { id: "panel", origin: "customer-panel", locator: "panel.csv" },
  ],
  rows: [
    { id: "nov-units", metric: "competitor-sales", kind: "estimated", observations: [
      { source: "orders", value: 100 }, { source: "panel", value: 120 },
    ] },
    { id: "dec-units", metric: "other", value: 130 },
  ],
  decisions: [{ use: "directional", rows: ["dec-units"] }],
};

if (isMain(import.meta.url)) {
  try {
    const [file, ...rest] = process.argv.slice(2);
    if (!file || rest.length) throw Error("Usage: evidence.mjs <evidence.json | - | --example>");
    const result = file === "--example" ? example : evaluateEvidence(JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8")));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
