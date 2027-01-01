#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { isMain } from "./is-main.mjs";

const choices = (...values) => ({ type: "string", enum: values });
const flag = (description) => ({ type: "boolean", description });
const integer = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const tags = (...values) => ({ type: "array", items: choices(...values), uniqueItems: true });

function record(properties, optional = {}) {
  return { type: "object", properties: { ...properties, ...optional }, required: Object.keys(properties), additionalProperties: false };
}

const contact = record({
  purpose: choices("promotion", "same-category-promotion", "cross-sell", "replenishment", "nurture",
    "discount-pressure", "check-in", "referral", "review-invite", "onboarding", "customer-service", "logistics", "urgent-transaction"),
  channel: choices("cn-sms", "cn-voice", "other"),
  permission: choices("explicit-consent", "no-explicit-consent", "unsubscribed"),
  openServiceCase: flag("Unresolved complaint, return, exchange, negative-feedback alert or severe delivery delay."),
  queuedGoalAlreadyConverted: flag("This queued message is for the same conversion goal already completed on another channel."),
  recentLargePurchase: flag("The customer is in the configured 7–14 day saturation period for a large or high-value purchase."),
  coldIntent: flag("The recipient has not formed an intention to buy."),
  positiveExperience: flag("First-use milestone or a high satisfaction response is confirmed."),
  consumptionFraction: { type: ["number", "null"], minimum: 0, description: "Elapsed / actual usage cycle; null if unknown." },
  localHour: { ...integer(0, 23), description: "Recipient-local hour, 0–23." },
  sentToday: { type: "integer", minimum: 0, description: "Cross-channel sends in the current local day, excluding this proposal." },
  marketingSentThisWeek: { type: "integer", minimum: 0 },
  dailyLimit: integer(1, 5),
}, {
  market: { ...choices("cn", "us", "eu", "uk", "other"), description: "Recipient's market. Needed to check consent outside cn-sms / cn-voice." },
  medium: { ...choices("sms", "voice", "email", "push", "other"), description: "Actual medium of this message." },
  softOptIn: flag("EU/UK only: existing customer, own similar products, opt-out offered at collection and in every message."),
  initiatedByCustomer: flag("With purpose customer-service: this answers a message the customer just sent."),
});

const crisis = record({
  caseType: { ...choices("unsupported-noise", "complaint-or-local-rumor", "unknown"),
    description: "Use unsupported-noise only for unsupported, low-volume allegations from ordinary accounts without independent corroboration." },
  reach: choices("contained", "widespread", "unknown"),
  harm: { ...choices("attributed", "confirmed-cause-unknown", "none", "unknown"),
    description: "Actual bodily, health or property harm; attributed means verified causal link to the organization's product, design or process." },
  fault: choices("none", "ethical-dispute", "legal-and-ethical", "unknown"),
  signals: tags("authority-media", "major-creator", "velocity-surge", "one-sided-condemnation",
    "repeated-complaints", "safety-or-public-interest", "executive-conduct", "internal-leak", "trending"),
  emotions: tags("pricing", "brand-arrogance", "safety", "labor", "identity-or-cultural-offense"),
});

function validField(field, value) {
  if (field.type === "array") {
    return Array.isArray(value) && new Set(value).size === value.length && value.every(item => field.items.enum.includes(item));
  }
  if (field.enum) return field.enum.includes(value);
  const types = Array.isArray(field.type) ? field.type : [field.type];
  if (value === null) return types.includes("null");
  if (types.includes("object")) {
    validate(field, value);
    return true;
  }
  if (types.includes("string")) return typeof value === "string" && value.trim().length > 0;
  if (types.includes("boolean")) return typeof value === "boolean";
  return Number.isFinite(value) && (!types.includes("integer") || Number.isInteger(value))
    && (field.minimum === undefined || value >= field.minimum) && (field.maximum === undefined || value <= field.maximum);
}

function validate(schema, facts) {
  if (!facts || typeof facts !== "object" || Array.isArray(facts)) throw Error("Expected a JSON object");
  for (const key of Object.keys(facts)) {
    if (!Object.hasOwn(schema.properties, key)) throw Error("Unknown input field: " + key);
  }
  for (const [key, field] of Object.entries(schema.properties)) {
    if (!Object.hasOwn(facts, key) && !schema.required.includes(key)) continue;
    if (!Object.hasOwn(facts, key) || !validField(field, facts[key])) throw Error("Missing or invalid field: " + key);
  }
}

// mc-automation reference: suppression precedes audience fit, which precedes send timing.
const servicePurposes = new Set(["onboarding", "customer-service", "logistics", "urgent-transaction"]);
const saturationOffers = new Set(["same-category-promotion", "cross-sell", "replenishment", "discount-pressure"]);
const coldOffers = new Set(["discount-pressure", "check-in", "referral"]);
// Conservative prior-consent cases only; other markets and state laws are not modeled.
function priorConsentRequired(f) {
  if (f.channel !== "other") return true;
  if (["cn", "us"].includes(f.market) && ["sms", "voice"].includes(f.medium)) return true;
  if (f.market === "us" && f.medium === "email") return false;
  if (["eu", "uk"].includes(f.market)) {
    if (f.medium === "voice") return true;
    if (["sms", "email"].includes(f.medium)) return !f.softOptIn;
  }
  return undefined; // No policy modeled for this combination.
}
const isReply = f => f.purpose === "customer-service" && f.initiatedByCustomer === true;
const contactRules = [
  ["suppress", "unsubscribed", (f, marketing) => marketing && f.permission === "unsubscribed"],
  ["suppress", "consent-required", (f, marketing) => marketing && f.permission !== "explicit-consent" && priorConsentRequired(f)],
  ["suppress", "goal-already-converted", f => f.queuedGoalAlreadyConverted],
  ["suppress", "unresolved-service-case", (f, marketing) => marketing && f.openServiceCase],
  ["suppress", "saturated-demand", f => f.recentLargePurchase && saturationOffers.has(f.purpose)],
  ["suppress", "cold-intent-mismatch", f => f.coldIntent && coldOffers.has(f.purpose)],
  ["defer", "experience-unconfirmed", f => ["review-invite", "referral"].includes(f.purpose) && !f.positiveExperience],
  ["defer", "unknown-consumption", f => f.purpose === "replenishment" && f.consumptionFraction === null],
  ["defer", "too-early-for-replenishment", f => f.purpose === "replenishment" && f.consumptionFraction < 0.75],
  ["reroute", "overdue-winback", f => f.purpose === "replenishment" && f.consumptionFraction > 1.2],
  ["defer", "quiet-hours", f => f.purpose !== "urgent-transaction" && !isReply(f) && (f.localHour >= 22 || f.localHour < 8)],
  ["defer", "daily-cap", f => !isReply(f) && f.sentToday >= f.dailyLimit],
  ["defer", "weekly-marketing-cap", (f, marketing) => marketing && f.marketingSentThisWeek >= 3],
];

export function contactDecision(facts) {
  validate(contact, facts);
  const marketing = !servicePurposes.has(facts.purpose);
  const rule = contactRules.find(([, , applies]) => applies(facts, marketing));
  if (rule) return { action: rule[0], reason: rule[1] };
  const result = { action: "allow", reason: "passed-contact-gates" };
  // Say so when consent could not be checked, so an allow is not read as a legal clearance.
  if (marketing && facts.permission !== "explicit-consent" && priorConsentRequired(facts) === undefined) {
    result.warning = facts.market && facts.medium
      ? "consent-not-checked-unsupported-market-or-medium"
      : "consent-not-checked-provide-market-and-medium";
  }
  return result;
}

// Factual classification is an input. A missing attribution is never interpreted as exoneration.
const basis = "依据模型填写的判断，需结合原始证据复核";
const quadrantRules = [
  [4, f => f.harm === "attributed" || f.fault === "legal-and-ethical"],
  [3, f => f.harm === "none" && f.fault === "ethical-dispute"],
  [2, f => f.harm === "none" && f.fault === "none" && f.reach === "widespread"],
  [1, f => f.harm === "none" && f.fault === "none" && f.reach === "contained"],
];
const responses = {
  1: "monitor-and-prepare-facts",
  2: "verify-with-source-and-publish-timed-updates",
  3: "acknowledge-impact-and-remedy",
  4: "compensate-and-issue-scoped-apology",
};

export function crisisDecision(facts) {
  validate(crisis, facts);
  const signals = [...facts.signals];
  if (facts.emotions.length >= 2) signals.push("multiple-sensitive-emotions");
  if (signals.length) {
    const quadrant = quadrantRules.find(([, applies]) => applies(facts))?.[0] ?? null;
    const frontlineRelief = quadrant === 4 || (facts.harm === "confirmed-cause-unknown" && facts.fault === "ethical-dispute");
    return { basis, tier: 3, quadrant, signals, frontlineRelief, action: responses[quadrant] ?? "investigate-harm-fault-and-reach" };
  }
  let tier = null;
  if (facts.reach === "contained" && facts.caseType === "complaint-or-local-rumor") tier = 2;
  if (facts.reach === "contained" && facts.caseType === "unsupported-noise" && facts.harm === "none") tier = 1;
  const action = { 1: "archive-and-monitor", 2: "resolve-case-privately" }[tier] ?? "verify-tier-observations";
  return { basis, tier, quadrant: null, signals, frontlineRelief: false, action };
}

const observed = (description) => ({ type: ["boolean", "null"], description });
const percent = { type: ["number", "null"], minimum: 0, maximum: 100 };
const paidMetrics = {
  L1: record({
    firstOrderCPA: { type: ["number", "null"], minimum: 0, description: "Acquisition cost per first order; use same currency as gross profit." },
    firstOrderGrossProfit: { type: ["number", "null"], description: "Gross profit amount per first order, not a percentage." },
    longTailConversionPct: percent, categoryConversionPct: percent,
    naturalRepeat30dMetTarget: observed("First-customer 30-day organic repeat rate met the category-specific target."),
  }),
  L2: record({
    organicBrandShareRising: observed("Organic brand-search share is steadily rising."),
    sceneROASDaysAtTarget: { type: ["integer", "null"], minimum: 0, description: "Consecutive days of stable segment-keyword ROAS at target." },
    searchConversionGapControlled: observed("Observed gap between search demand and realized conversion is controlled."),
  }),
  L3: record({
    categoryConversionAmongLeaders: observed("Category-keyword conversion ranks among industry leaders."),
    repeatCustomerContributionPct: percent, blendedROASHealthy: observed("Blended ROAS meets the business-specific target."),
  }),
  L4: record({
    categoryAndMindShareRemainLeading: observed("Both market share and brand mentions remain among category leaders."),
    premiumBasketOrCrossCategoryRepeat: observed("The assortment supports high-margin add-ons or repeat buying across categories."),
  }),
};

const paidSchemas = Object.fromEntries(Object.entries(paidMetrics).map(([stage, metrics]) => [stage, record({
  stage: choices(stage), mismatchWarning: flag("The CMO identified a mismatch between competitive stage and proposed paid reach."),
  priorPerformanceStable: observed("CPA/ROAS and organic repeat targets are stably met at the prior level; null if unverified."), metrics,
})]));

const targeting = {
  L1: ["pain-point-long-tail", "scenario-specific-keywords", "engaged-seed-audience"],
  L2: ["own-brand-defense", "competitor-comparison-scenes", "one-percent-purchaser-lookalike"],
  L3: ["core-category-terms", "high-intent-category-audience", "cross-platform-search-retargeting"],
  L4: ["broad-lifestyle-audience", "brand-partnership-awareness", "major-promotion-placements"],
};
const nextStage = { L1: "L2", L2: "L3", L3: "L4", L4: null };

function paidChecks(stage, m) {
  switch (stage) {
    case "L1": return {
      cpaBelowGrossProfit: m.firstOrderCPA === null || m.firstOrderGrossProfit === null ? null : m.firstOrderCPA < m.firstOrderGrossProfit,
      conversionAtBenchmark: m.longTailConversionPct === null || m.categoryConversionPct === null ? null : m.longTailConversionPct >= m.categoryConversionPct,
      naturalRepeat30dMetTarget: m.naturalRepeat30dMetTarget,
    };
    case "L2": return {
      organicBrandShareRising: m.organicBrandShareRising,
      twoWeeksAtTargetROAS: m.sceneROASDaysAtTarget === null ? null : m.sceneROASDaysAtTarget >= 14,
      searchConversionGapControlled: m.searchConversionGapControlled,
    };
    case "L3": return {
      categoryConversionAmongLeaders: m.categoryConversionAmongLeaders,
      repeatContributionAtLeast30Pct: m.repeatCustomerContributionPct === null ? null : m.repeatCustomerContributionPct >= 30,
      blendedROASHealthy: m.blendedROASHealthy,
    };
    case "L4": return { ...m };
  }
}

export function paidExpansion(facts) {
  if (!facts || !Object.hasOwn(paidSchemas, facts.stage)) throw Error("Expected verified current stage L1–L4");
  validate(paidSchemas[facts.stage], facts);
  const checks = { priorPerformanceStable: facts.priorPerformanceStable, ...paidChecks(facts.stage, facts.metrics) };
  const results = Object.values(checks);
  const targetingStage = facts.mismatchWarning ? "L1" : facts.stage;
  let recommendation = "maintain-current-stage";
  if (facts.mismatchWarning) recommendation = "lock-to-L1";
  else if (results.includes(false)) recommendation = "hold-expansion";
  else if (results.includes(null)) recommendation = "collect-evidence";
  else if (nextStage[facts.stage]) recommendation = "eligible-for-next-stage";
  return { basis, checks, recommendation, targetingStage, targeting: targeting[targetingStage],
    eligibleNextStage: recommendation === "eligible-for-next-stage" ? nextStage[facts.stage] : null };
}

const sampleDimension = record({
  score: integer(0, 5), canImprove: flag("Can the weak dimension realistically be improved before sampling?"),
  observation: { type: "string", pattern: "\\S", description: "Evidence from image searches, prices, manufacturing tests or actual community posts." },
});
const sample = record(Object.fromEntries(Object.entries({
  imageSearchDifferentiation: "Higher scores mean fewer exact image matches and greater observed price dispersion.",
  lightManufacturing: "Higher scores mean at least two of shape, color, surface or graphics can be modified without heavy molds.",
  packagingPremium: "Higher scores mean accessories can raise perceived value without consuming the target margin.",
  communitySharing: "Higher scores mean actual collecting, sharing or upgrade discussions in the target community.",
}).map(([key, description]) => [key, { ...sampleDimension, description }])));

export function samplePotential(facts) {
  validate(sample, facts);
  const entries = Object.entries(facts);
  const total = entries.reduce((sum, [, item]) => sum + item.score, 0);
  const vetoes = entries.filter(([, item]) => item.score <= 1 && !item.canImprove).map(([key]) => key);
  let recommendation = "avoid-premium-route";
  if (vetoes.length) recommendation = "veto";
  else if (total >= 15) recommendation = "sample";
  else if (total >= 10) recommendation = "improve-or-test";
  return { basis, total, vetoes, recommendation, trialUnits: recommendation === "sample" ? [5, 20] : null };
}

const intake = record({
  completedCampaigns: { type: "integer", minimum: 0 },
  productiveConversations: { type: "integer", minimum: 0 },
  experienced: flag("The user has explicitly requested experienced-partner communication."),
  risk: choices("routine", "paid-expansion", "public-response", "cold-incentives", "global-repositioning", "unsupported-consumer-threat"),
  response: choices("initial", "awaiting-confirmation", "confirmed", "explicit-skip"),
});

export function intakeDecision(facts) {
  validate(intake, facts);
  let stage = "new";
  if (facts.experienced || facts.completedCampaigns >= 4) stage = "partner";
  else if (facts.completedCampaigns >= 1 || facts.productiveConversations >= 3) stage = "building";
  let action = "deliver";
  if (facts.risk === "unsupported-consumer-threat") action = "decline-threat";
  else if (facts.risk !== "routine") {
    if (facts.response === "initial") action = "object-once";
    if (facts.response === "awaiting-confirmation") action = "await-user";
  }
  return { stage, action };
}

if (isMain(import.meta.url)) {
  const commands = {
    intake: [intake, intakeDecision], contact: [contact, contactDecision], crisis: [crisis, crisisDecision],
    "paid-expansion": [{ oneOf: Object.values(paidSchemas) }, paidExpansion], "sample-potential": [sample, samplePotential],
  };
  const usage = "domain-decisions.mjs <intake|contact|crisis|paid-expansion|sample-potential> <--schema|facts.json|->";
  try {
    const [command, input, ...rest] = process.argv.slice(2);
    if (command === "--help" && !input) console.log(usage);
    else {
      if (!Object.hasOwn(commands, command) || !input || rest.length) throw Error(usage);
      const [schema, decide] = commands[command];
      const result = input === "--schema" ? schema : decide(JSON.parse(readFileSync(input === "-" ? 0 : input, "utf8")));
      console.log(JSON.stringify(result, null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
