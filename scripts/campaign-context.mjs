import { lstatSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";
import { SKILLS, ownerFor } from "./skill-registry.mjs";

const COMMON = ["brief.md", "brand.md", "insight.md"];
const INPUTS = {
  "mc-aigc": [...COMMON, "product.md", "monitor.md", "compete.md", "research.md", "analytics.md", "copy.md", "content/", "video-research.json"],
  "mc-analytics": [...COMMON, "product.md", "retain.md", "dtc.md", "video-research.json"],
  "mc-retain": [...COMMON, "analytics.md"],
  "mc-content": ["brief.md", "brand.md", "strategy.md"],
  "mc-copy": ["brand.md", "insight.md", "content/", "dtc.md"],
  "mc-selection": [...COMMON, "research.md", "monitor.md", "compete.md"],
  "mc-research": [...COMMON, "monitor.md", "compete.md"],
  "mc-product": ["insight.md", "research.md", "selection.md"],
  "mc-seo": ["brief.md", "research.md", "monitor.md", "compete.md", "product.md"],
  "mc-dtc": ["brief.md", "brand.md", "copy.md", "analytics.md"],
  "mc-orchestrate": ["brief.md", "brand.md", "monitor.md", "compete.md", "insight.md", "research.md", "selection.md", "product.md", "strategy.md"],
};
const ALL_OUTPUTS = [...new Set(Object.values(SKILLS).flatMap(spec => spec.files))].map(f => f === "content/{平台}.md" ? "content/" : f);

function component(value, label) {
  if (typeof value !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N}\p{M}._ -]*$/u.test(value) || /[ .]$/.test(value)) {
    throw new Error(`Invalid ${label}: expected a single name`);
  }
  return value;
}

function fallbackDate(date) {
  if (date === undefined) {
    const now = new Date();
    date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  }
  const parsed = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error("Expected a valid date (YYYY-MM-DD)");
  }
  return date.replaceAll("-", "");
}

function campaignSlug({ slug, brand, product, scenario, market, date }) {
  if (slug !== undefined) return component(slug, "slug");
  const name = [brand ?? product, scenario, market].filter(Boolean).join("-")
    .normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-+|-+$/g, "");
  return name || "campaign-" + fallbackDate(date);
}

function inspect(path, type) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (stat.isSymbolicLink()) throw new Error("Refusing linked campaign path: " + path);
  if (type === "dir" ? !stat.isDirectory() : !stat.isFile()) throw new Error("Unexpected campaign path type: " + path);
  return true;
}

export function campaignContext(skill, options = {}) {
  if (!Object.hasOwn(SKILLS, skill)) throw new Error("Unknown skill: " + skill);
  const slug = campaignSlug(options);
  const directory = posix.join("campaigns", slug);
  const workspace = options.workspace ?? process.env.MC_WORKSPACE ?? process.cwd();
  const absolute = join(workspace, directory);
  inspect(join(workspace, "campaigns"), "dir");
  inspect(absolute, "dir");
  const platform = options.platform === undefined ? null : component(options.platform, "platform");
  const files = SKILLS[skill].files.map(f => {
    if (f !== "content/{平台}.md") return f;
    if (!platform) throw new Error("mc-content requires --platform <name>");
    return `content/${platform}.md`;
  });
  let destinations = files;
  if (options.output !== undefined) {
    if (!files.includes(options.output)) throw new Error(`Invalid output for ${skill}: ${options.output}`);
    destinations = [options.output];
  }
  const inputs = ["mc-review", "mc-report", "mc-diagnose"].includes(skill) ? ALL_OUTPUTS : INPUTS[skill] ?? COMMON;
  const upstream = [];
  if (["mc-monitor", "mc-research", "mc-insight"].includes(skill) && inspect(join(absolute, "video-research.json"), "file")) {
    upstream.push("video-research.json");
  }
  const contentDir = join(absolute, "content");
  if (destinations.some(f => f.startsWith("content/"))) inspect(contentDir, "dir");
  for (const file of destinations) inspect(join(absolute, file), "file");
  for (const input of inputs) {
    if (input === "content/") {
      if (!inspect(contentDir, "dir")) continue;
      const names = platform ? [platform + ".md"] : readdirSync(contentDir).sort();
      for (const name of names) {
        const file = "content/" + name;
        if (ownerFor(file) === "mc-content" && !destinations.includes(file) && inspect(join(absolute, file), "file")) upstream.push(file);
      }
    } else if (!destinations.includes(input) && inspect(join(absolute, input), "file")) upstream.push(input);
  }
  if (["mc-aigc","mc-analytics","mc-report"].includes(skill) && inspect(join(absolute,"video-rounds"),"dir")) {
    for (const name of readdirSync(join(absolute,"video-rounds")).sort()) {
      if (/^[A-Za-z][\w-]*\.json$/.test(name) && inspect(join(absolute,"video-rounds",name),"file"))
        upstream.push("video-rounds/" + name);
    }
  }
  if (inspect(join(absolute, "research"), "dir")) {
    for (const file of ["evidence.json", "sources.json", "gaps.md", "contradictions.md"]) {
      if (inspect(join(absolute, "research", file), "file")) upstream.push("research/" + file);
    }
  }
  return {
    slug,
    directory,
    upstream: upstream.map(file => posix.join(directory, file)),
    destinations: destinations.map(file => posix.join(directory, file)),
  };
}
