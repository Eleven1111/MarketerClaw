#!/usr/bin/env node
import { isMain } from "./is-main.mjs";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { parseArgs } from "node:util";
import { campaignContext } from "./campaign-context.mjs";
import { fileURLToPath } from "node:url";

import { SKILLS, ownerFor, routeSkill, dispatchRequest } from "./skill-registry.mjs";
import { renderBlankBrief } from "./check-required-fields.mjs";
import { requirementsFor } from "./skill-requirements.mjs";
import { campaignResearchLevel } from "./research.mjs";
import { checkDeliverable } from "./check-deliverable.mjs";
import { ICE_POLICY } from "./check-ice.mjs";
import { writableSections } from "./memory-ops.mjs";
import { renderDeliveryCard } from "./delivery-card.mjs";
import { referenceFiles } from "./check-compliance-refs.mjs";

export { SKILLS, ownerFor, routeSkill, dispatchRequest };

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const contextFlags = ["workspace", "slug", "brand", "product", "scenario", "market", "date", "platform", "output"];

export function skillContract(skill) {
  if (!Object.hasOwn(SKILLS, skill)) throw new Error(`Unknown skill: ${skill}`);
  const { triggers, ...spec } = SKILLS[skill];
  const result = { skill, scriptsDir, ...spec, modes: requirementsFor(skill) };
  if (spec.confidence) result.evidence = ["evidence.mjs", "<evidence.json>"];
  if (skill === "mc-research") {
    result.research = {
      init: ["research.mjs", "init", "<campaign-directory>", "<level>"],
      plan: ["research.mjs", "plan", "<campaign-directory>"],
      record: ["research.mjs", "record", "<campaign-directory>"],
      close: ["research.mjs", "close", "<campaign-directory>"],
      status: ["research.mjs", "status", "<campaign-directory>"],
      recheck: ["skill-requirements.mjs", "recheck", "<campaign-directory>", "<claim-id>"],
      jsonStdin: ["plan", "record", "close"], defaultLevel: "quick",
    };
  }
  if (spec.ice) result.ice = ICE_POLICY;
  result.tools = ["detect-tools.mjs", "--skill", skill, "--json"];
  result.referenceTopics = referenceFiles(skill).map(({ topic }) => topic);
  if (result.referenceTopics.length) result.referenceLookup = ["check-compliance-refs.mjs", "--show", skill + "/<topic>"];
  if (["mc-automation", "mc-retain", "mc-community"].includes(skill)) result.decision = ["domain-decisions.mjs", "contact", "<facts.json>"];
  if (["mc-diagnose", "mc-monitor"].includes(skill)) result.decision = ["domain-decisions.mjs", "crisis", "<facts.json>"];
  if (["mc-cmo", "mc-orchestrate", "mc-dtc"].includes(skill)) result.paidExpansion = ["domain-decisions.mjs", "paid-expansion", "<facts.json>"];
  if (["mc-selection", "mc-product"].includes(skill)) result.samplePotential = ["domain-decisions.mjs", "sample-potential", "<facts.json>"];
  if (["mc-orchestrate", "mc-report", "mc-analytics", "mc-retain", "mc-automation"].includes(skill)) {
    result.outcome = {record: ["outcome.mjs", "record", "<plan.json>"],
      resolve: ["outcome.mjs", "resolve", "<id>", "<rates.csv>", "<receipt>"],
      calibrate: ["outcome.mjs", "calibrate"],
      list: ["outcome.mjs", "list"]};
  }
  if (skill === "mc-orchestrate") result.briefTemplate = ["skill-contract.mjs", "--brief-template"];
  if (skill === "mc-review") result.markets = ["check-compliance-refs.mjs", "--for-review", "<markets>"];
  if (skill === "mc-cmo") {
    result.route = ["skill-contract.mjs", "--dispatch", "<request>"];
    result.intake = ["domain-decisions.mjs", "intake", "<classified-facts.json>"];
    result.catalog = Object.fromEntries(
      Object.entries(SKILLS)
        .filter(([id]) => id !== "mc-cmo")
        .map(([id, item]) => [id, item.files])
    );
  }
  result.context = ["skill-contract.mjs", "--context", skill];
  result.contextFlags = contextFlags;
  if (skill === "mc-content") result.context.push("--platform", "<platform>");
  if (spec.files.length) {
    result.finish = ["skill-contract.mjs", "--finish", skill, "campaigns/<slug>/<file>"];
  }
  if (spec.memory) {
    result.memoryRead = ["memory-ops.mjs", "read", "--layer", "resident"];
    if (skill === "mc-memory") result.memoryPreviews = ["migrate", "supersede", "resolve", "archive"];
    result.memorySections = writableSections(skill);
    result.memoryCheck = ["memory-ops.mjs", "check", "<candidate>", "--writer", skill, "--before", "<original>"];
  }
  return result;
}

// Read-only handoff: validate the selected skill owns the output before checking it.
// The returned card can be shown directly when the file has no embedded card.
export function finishDelivery(skill, path, content, mode, directory = dirname(path)) {
  const parts = path.replaceAll("\\", "/").split("/");
  const start = parts.lastIndexOf("campaigns");
  const slug = parts[start + 1];
  if (start < 0 || !slug || slug === "." || slug === "..") throw new Error("Expected campaigns/<slug>/<file>");
  const output = parts.slice(start + 2).join("/");
  if (ownerFor(output) !== skill || !Object.hasOwn(SKILLS, skill)) {
    throw new Error(`Output ${output} is not registered to ${skill}`);
  }
  if (skill === "mc-research") mode ??= campaignResearchLevel(directory);
  const report = checkDeliverable(content, output, { mode, directory });
  return { ...report, card: report.ok ? renderDeliveryCard(skill, path, content, report.checks) : null };
}

export function runContract(args) {
  const [command, arg, path] = args;
  try {
    let result;
    if (command === "--brief-template" && args.length === 1) {
      process.stdout.write(renderBlankBrief());
      return;
    }
    if (command === "--context" && arg) {
      const options = Object.fromEntries(contextFlags.map(key => [key, { type: "string" }]));
      const { values } = parseArgs({ args: args.slice(2), options, strict: true });
      result = campaignContext(arg, values);
      if (arg === "mc-research") {
        const base = values.workspace ?? process.env.MC_WORKSPACE ?? process.cwd();
        result.scriptsDir = scriptsDir;
        result.researchLevel = campaignResearchLevel(resolve(base, result.directory));
      }
    } else if (!command) result = Object.keys(SKILLS);
    else if (command === "--owner" && arg) {
      result = ownerFor(arg);
      if (!result) throw new Error(`Unknown output: ${arg}`);
    } else if (command === "--route" && arg) result = routeSkill(arg);
    else if (command === "--dispatch" && arg) result = dispatchRequest(arg);
    else if (command === "--finish" && arg && path) {
      const { values, positionals } = parseArgs({
        args: args.slice(3),
        options: { mode: { type: "string" }, workspace: { type: "string" } },
        strict: true,
      });
      if (positionals.length) throw new Error("Expected [--mode <mode>] [--workspace <dir>]");
      const base = values.workspace ?? process.env.MC_WORKSPACE ?? process.cwd();
      const diskPath = isAbsolute(path) ? path : resolve(base, path);
      const level = arg === "mc-research"
        ? values.mode === "full" ? "deep" : values.mode ?? campaignResearchLevel(dirname(diskPath))
        : undefined;
      result = finishDelivery(arg, path, readFileSync(diskPath, "utf8"), level ?? values.mode, dirname(diskPath));
      if (level) Object.assign(result, { scriptsDir, researchLevel: level });
      if (!result.ok) process.exitCode = 1;
    } else result = skillContract(command);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    reportError(error);
  }
}

function reportError(error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (isMain(import.meta.url)) runContract(process.argv.slice(2));
