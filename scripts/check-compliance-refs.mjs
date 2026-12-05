#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MAX_AGE_DAYS = 180;
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = /^mc-[a-z0-9-]+$/.test(basename(packageRoot)) && existsSync(join(packageRoot, "SKILL.md"));
const skillsDir = standalone ? dirname(packageRoot) : join(packageRoot, "skills");
const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isText = (x) => typeof x === "string" && x.trim().length > 0;
const isFact = (x) => isText(x) || (Array.isArray(x) && x.length > 0 && x.every(isText));

export function referenceFiles(skill, root = skillsDir) {
  const refs = [];
  for (const d of readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory() || !/^mc-[a-z0-9-]+$/.test(d.name) || (skill && skill !== d.name)) continue;
    if (standalone && root === skillsDir && d.name !== basename(packageRoot)) continue;
    const data = join(root, d.name, "data");
    if (!existsSync(data)) continue;
    for (const name of readdirSync(data)) {
      if (name.endsWith(".json")) refs.push({ skill: d.name, topic: name.slice(0, -5), filePath: join(data, name) });
    }
  }
  return refs.sort((a, b) => a.filePath.localeCompare(b.filePath, "en"));
}

function utcDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().startsWith(s) ? d : null;
}

function validSourceURL(url) {
  if (typeof url !== "string" || /\s/.test(url)) return false;
  try {
    return ["http:", "https:"].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

export function checkReference(doc, { freshness = false, today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];
  let ageDays = null;
  if (!isObject(doc)) return { errors: ["expected a reference object"], ageDays };
  const date = utcDate(doc.last_verified);
  if (!date) errors.push("invalid last_verified date");
  if (freshness) {
    const now = utcDate(today);
    if (!now) errors.push("invalid evaluation date");
    else if (date) {
      ageDays = (now - date) / 86_400_000;
      if (ageDays < -1) errors.push("last_verified is in the future");
      if (ageDays > MAX_AGE_DAYS) errors.push(`last_verified is ${ageDays} days old`);
      ageDays = Math.max(ageDays, 0);
    }
  }
  const sources = isObject(doc.sources) ? doc.sources : {};
  if (!Object.keys(sources).length) errors.push("expected a nonempty source registry");
  const cited = new Set();
  if (!Array.isArray(doc.records) || !doc.records.length) errors.push("expected nonempty records");
  for (const [i, row] of (Array.isArray(doc.records) ? doc.records : []).entries()) {
    if (!isObject(row) || !isText(row.subject) || !isObject(row.fields) ||
        !Object.keys(row.fields).length || !Object.values(row.fields).every(isFact)) {
      errors.push(`record ${i + 1}: missing subject or fields`);
      continue;
    }
    if (!Array.isArray(row.sources) || row.sources.length === 0) {
      errors.push(`${row.subject}: missing sources`);
      continue;
    }
    for (const id of row.sources) {
      if (!Number.isSafeInteger(id) || id < 1 || !Object.hasOwn(sources, id)) {
        errors.push(`${row.subject}: unknown source ${id}`);
      }
      cited.add(String(id));
    }
    for (const value of Object.values(row.fields).flat()) {
      for (const [, id] of value.matchAll(/\[(\d+)\]/g)) {
        if (!row.sources.includes(Number(id))) errors.push(`${row.subject}: unlinked inline source ${id}`);
      }
    }
  }
  if (doc.product_policies !== undefined) {
    if (!Array.isArray(doc.product_policies)) errors.push("expected product_policies array");
    const ids = new Set();
    for (const policy of Array.isArray(doc.product_policies) ? doc.product_policies : []) {
      if (!isObject(policy) || !isText(policy.id) || ids.has(policy.id) || !isText(policy.field) ||
          typeof policy.equals !== "boolean" || policy.severity !== "block" ||
          !isText(policy.finding) || !isText(policy.remedy) || !Array.isArray(policy.sources)) {
        errors.push("invalid product policy");
        continue;
      }
      ids.add(policy.id);
      for (const id of policy.sources) {
        if (!Number.isSafeInteger(id) || id < 1 || !Object.hasOwn(sources, id)) errors.push(`${policy.id}: unknown source ${id}`);
        cited.add(String(id));
      }
    }
  }
  for (const [id, source] of Object.entries(sources)) {
    if (!isObject(source) || !isText(source.title) || !validSourceURL(source.url)) errors.push(`source ${id}: missing title or HTTP(S) URL`);
    if (!cited.has(id)) errors.push(`source ${id}: never cited`);
  }
  return { errors, ageDays };
}

// Return only applicable records and their sources. Unverified notes never become findings.
export function selectRecords(doc, term = "") {
  const query = term.trim().toLowerCase();
  const records = doc.records.filter(({ subject, scope, fields }) =>
    [subject, scope, ...Object.values(fields).flat()].some((v) => v?.toLowerCase().includes(query)));
  const policies = doc.product_policies?.filter(p =>
    [p.id, p.field, p.finding, p.remedy, p.basis].some(value => value?.toLowerCase().includes(query)));
  return { ...doc, records, ...(policies && { product_policies: policies }), sources: supportingSources(doc, [...records, ...(policies ?? [])]) };
}

function supportingSources(doc, rows) {
  const ids = new Set(rows.flatMap(row => row.sources.map(String)));
  return Object.fromEntries(Object.entries(doc.sources).filter(([id]) => ids.has(id)));
}

export function assessAiAsset(doc, asset) {
  if (typeof asset?.generated !== "boolean") throw Error("classify asset.generated as true or false");
  if (!doc.product_policies?.length) throw Error("missing AI product policies");
  const findings = asset.generated ? doc.product_policies.filter(({ field, equals }) => {
    if (!Object.hasOwn(asset, field) || typeof asset[field] !== "boolean") throw Error(`classify ${field} as true or false`);
    return asset[field] === equals;
  }) : [];
  return { basis: "MarketerClaw product policy", findings, sources: supportingSources(doc, findings) };
}

export function reviewTopics(markets, { ai = false, sensitive = false } = {}) {
  const jurisdictions = { cn: "cn", us: "us", uk: "uk", eu: "eu", jp: "jp-kr", kr: "jp-kr", "jp-kr": "jp-kr", sea: "sea" };
  const topics = new Set();
  for (const value of markets) {
    const market = value.trim().toLowerCase();
    if (!Object.hasOwn(jurisdictions, market)) throw Error("unsupported review market: " + value);
    topics.add("mc-review/compliance-" + jurisdictions[market]);
  }
  if (!topics.size) throw Error("specify at least one review market");
  if (ai) topics.add("mc-review/ai-content");
  if (sensitive) topics.add("mc-review/sensitive-categories");
  return [...topics];
}

function readReference(ref) {
  return JSON.parse(readFileSync(ref.filePath, "utf8"));
}

const usage = "check-compliance-refs.mjs [--freshness] [--today YYYY-MM-DD] | --list [mc-skill] | --for-review cn,eu [--ai] [--sensitive] | --show mc-skill/topic [--match term] | --assess-ai asset.json";
function main(args) {
  if (args[0] === "--help") return console.log(usage);
  if (args[0] === "--assess-ai" && args.length === 2) {
    const ref = referenceFiles("mc-review").find(r => r.topic === "ai-content");
    if (!ref) throw Error("missing installed reference: mc-review/ai-content");
    const doc = readReference(ref);
    const { errors } = checkReference(doc);
    if (errors.length) throw Error(errors.join("\n"));
    const result = assessAiAsset(doc, JSON.parse(readFileSync(args[1], "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (result.findings.length) process.exitCode = 1;
    return;
  }
  if (args[0] === "--for-review") {
    if (!args[1] || args.slice(2).some(arg => !["--ai", "--sensitive"].includes(arg))) throw Error(usage);
    const ids = reviewTopics(args[1].split(","), { ai: args.includes("--ai"), sensitive: args.includes("--sensitive") });
    const installed = new Set(referenceFiles("mc-review").map(ref => "mc-review/" + ref.topic));
    for (const id of ids) if (!installed.has(id)) throw Error("missing installed reference: " + id);
    return console.log(JSON.stringify(ids));
  }
  if (args[0] === "--list" && args.length <= 2) {
    const ids = referenceFiles(args[1]).map((r) => r.skill + "/" + r.topic);
    console.log(JSON.stringify(ids));
    return;
  }
  if (args[0] === "--show" && (args.length === 2 || (args.length === 4 && args[2] === "--match"))) {
    const reference = referenceFiles().find((r) => `${r.skill}/${r.topic}` === args[1]);
    if (!reference) throw Error("unknown reference: " + args[1]);
    const doc = readReference(reference);
    const { errors } = checkReference(doc);
    if (errors.length) throw Error(errors.join("\n"));
    console.log(JSON.stringify({ ...selectRecords(doc, args[3]), freshness: checkReference(doc, { freshness: true }) }, null, 2));
    return;
  }
  let freshness = false, today;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--freshness") freshness = true;
    else if (args[i] === "--today" && utcDate(args[i + 1])) today = args[++i];
    else throw Error(usage);
  }
  const files = referenceFiles();
  if (!files.length) throw Error("no installed reference catalogs");
  for (const ref of files) {
    const { errors, ageDays } = checkReference(readReference(ref), { freshness, today });
    if (errors.length) {
      process.exitCode = 1;
      console.error(`${ref.skill}/${ref.topic}: ${errors.join(", ")}`);
    } else {
      console.log(`✓ ${ref.skill}/${ref.topic}${ageDays === null ? "" : ` (${ageDays} days old)`}`);
    }
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
