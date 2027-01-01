import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { contactDecision, crisisDecision, paidExpansion, samplePotential, intakeDecision } from "../scripts/domain-decisions.mjs";

const contact = {
  purpose: "replenishment", channel: "other", permission: "explicit-consent",
  openServiceCase: false, queuedGoalAlreadyConverted: false, recentLargePurchase: false,
  coldIntent: false, positiveExperience: true, consumptionFraction: 0.8,
  localHour: 12, sentToday: 0, marketingSentThisWeek: 0, dailyLimit: 4,
};
const check = (changes) => contactDecision({ ...contact, ...changes });
const crisis = {
  caseType: "unsupported-noise", reach: "contained", harm: "none", fault: "none", signals: [], emotions: [],
};
const triage = (changes) => crisisDecision({ ...crisis, ...changes });

test("unsubscribing, open cases and completed goals take precedence over promotion eligibility", () => {
  for (const purpose of ["promotion", "review-invite", "referral", "nurture", "replenishment"]) {
    assert.equal(check({ purpose, openServiceCase: true }).reason, "unresolved-service-case");
    assert.equal(check({ purpose, permission: "unsubscribed", openServiceCase: true }).reason, "unsubscribed");
    assert.equal(check({ purpose, queuedGoalAlreadyConverted: true }).reason, "goal-already-converted");
  }
  assert.equal(check({ purpose: "customer-service", openServiceCase: true, permission: "unsubscribed" }).action, "allow");
  assert.equal(check({ purpose: "logistics", recentLargePurchase: true, permission: "unsubscribed" }).action, "allow");
});

test("demand, intent, experience and channel gates retain their distinct boundaries", () => {
  for (const consumptionFraction of [0.75, 0.85, 0.851, 1, 1.2]) assert.equal(check({ consumptionFraction }).action, "allow");
  for (const consumptionFraction of [0.49, 0.749, null])
    assert.notEqual(check({ consumptionFraction }).action, "allow");
  assert.equal(check({ consumptionFraction: 0.6 }).reason, "too-early-for-replenishment");
  assert.deepEqual(check({ consumptionFraction: 1.21 }), { action: "reroute", reason: "overdue-winback" });
  assert.equal(check({ consumptionFraction: 3, openServiceCase: true }).action, "suppress");
  assert.equal(check({ recentLargePurchase: true, consumptionFraction: 0.8 }).action, "suppress");
  for (const purpose of ["cross-sell", "same-category-promotion"])
    assert.equal(check({ purpose, recentLargePurchase: true }).reason, "saturated-demand");
  for (const purpose of ["discount-pressure", "check-in", "referral"])
    assert.equal(check({ purpose, coldIntent: true }).reason, "cold-intent-mismatch");
  assert.equal(check({ purpose: "nurture", coldIntent: true }).action, "allow");
  assert.equal(check({ purpose: "review-invite", positiveExperience: false }).reason, "experience-unconfirmed");
  for (const channel of ["cn-sms", "cn-voice"])
    assert.equal(check({ channel, permission: "no-explicit-consent" }).reason, "consent-required");
});

test("quiet hours, daily and weekly caps operate at their documented edges", () => {
  for (const localHour of [22, 23, 0, 7]) assert.equal(check({ localHour }).reason, "quiet-hours");
  for (const localHour of [8, 21]) assert.equal(check({ localHour }).action, "allow");
  assert.equal(check({ localHour: 2, purpose: "urgent-transaction" }).action, "allow");
  assert.equal(check({ sentToday: 3, dailyLimit: 3 }).reason, "daily-cap");
  assert.equal(check({ sentToday: 4, dailyLimit: 5 }).action, "allow");
  assert.equal(check({ marketingSentThisWeek: 3 }).reason, "weekly-marketing-cap");
});

test("quiet noise stays private; low-volume concrete complaints go to case resolution", () => {
  assert.equal(triage({}).tier, 1);
  assert.equal(triage({ caseType: "complaint-or-local-rumor" }).tier, 2);
  assert.equal(triage({ caseType: "unknown" }).tier, null);
  assert.equal(triage({ reach: "unknown" }).tier, null);
});

test("each observed escalation flag or two distinct high-sensitivity themes overrides a small reach", () => {
  for (const signal of ["authority-media", "major-creator", "velocity-surge", "one-sided-condemnation",
    "repeated-complaints", "safety-or-public-interest", "executive-conduct", "internal-leak", "trending"]) {
    assert.equal(triage({ signals: [signal] }).tier, 3, signal);
  }
  assert.equal(triage({ emotions: ["pricing"] }).tier, 1);
  assert.equal(triage({ emotions: ["pricing", "labor"] }).tier, 3);
  assert.throws(() => triage({ emotions: ["pricing", "pricing"] }));
});

test("verified harm overrides reach and compliance, and unverified attribution stays unresolved", () => {
  const escalated = { signals: ["safety-or-public-interest"] };
  for (const reach of ["contained", "widespread", "unknown"]) {
    assert.equal(triage({ ...escalated, reach, harm: "attributed", fault: "none" }).quadrant, 4);
    assert.equal(triage({ ...escalated, reach, fault: "legal-and-ethical" }).quadrant, 4);
    assert.equal(triage({ ...escalated, reach, fault: "ethical-dispute" }).quadrant, 3);
  }
  assert.equal(triage(escalated).quadrant, 1);
  assert.equal(triage({ ...escalated, reach: "widespread" }).quadrant, 2);
  assert.equal(triage({ ...escalated, harm: "unknown" }).quadrant, null);
  const pending = triage({ ...escalated, harm: "confirmed-cause-unknown", fault: "ethical-dispute" });
  assert.equal(pending.quadrant, null);
  assert.equal(pending.frontlineRelief, true);
});

test("invalid facts fail closed and both CLI commands expose usable schemas", () => {
  for (const changes of [{ channel: "invented" }, { sentToday: -1 }, { localHour: 24 }, { dailyLimit: 6 },
    { openServiceCase: "false" }, { consumptionFraction: -1 }, { sentTodai: 0 }]) assert.throws(() => check(changes));
  assert.throws(() => contactDecision({ purpose: "promotion" }));
  assert.throws(() => triage({ signals: ["rumor"] }));
  const cli = fileURLToPath(new URL("../scripts/domain-decisions.mjs", import.meta.url));
  for (const [cmd, facts] of [["contact", contact], ["crisis", crisis]]) {
    const help = spawnSync(process.execPath, [cli, cmd, "--schema"], { encoding: "utf8" });
    assert.equal(help.status, 0, help.stderr);
    const schema = JSON.parse(help.stdout);
    assert.deepEqual(schema.required.sort(), Object.keys(facts).sort());
    const run = spawnSync(process.execPath, [cli, cmd, "-"], { input: JSON.stringify(facts), encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(JSON.parse(run.stdout));
  }
});

test("paid targeting changes one stage at a time and a CMO mismatch locks L1", () => {
  const metrics = {
    firstOrderCPA: 19, firstOrderGrossProfit: 20, longTailConversionPct: 1.5,
    categoryConversionPct: 1.5, naturalRepeat30dMetTarget: true,
  };
  const facts = { stage: "L1", mismatchWarning: false, priorPerformanceStable: true, metrics };
  assert.match(paidExpansion(facts).basis, /模型填写的判断/);
  assert.equal(paidExpansion(facts).eligibleNextStage, "L2");
  assert.equal(paidExpansion({ ...facts, metrics: { ...metrics, firstOrderCPA: 20 } }).recommendation, "hold-expansion");
  assert.equal(paidExpansion({ ...facts, metrics: { ...metrics, firstOrderGrossProfit: -1 } }).eligibleNextStage, null);
  assert.equal(paidExpansion({ ...facts, metrics: { ...metrics, naturalRepeat30dMetTarget: null } }).recommendation, "collect-evidence");
  assert.equal(paidExpansion({ ...facts, priorPerformanceStable: false }).eligibleNextStage, null);
  const l2 = { ...facts, stage: "L2", metrics: { organicBrandShareRising: true, sceneROASDaysAtTarget: 14, searchConversionGapControlled: true } };
  assert.equal(paidExpansion(l2).eligibleNextStage, "L3");
  assert.equal(paidExpansion({ ...l2, metrics: { ...l2.metrics, sceneROASDaysAtTarget: 13 } }).eligibleNextStage, null);
  const locked = paidExpansion({ ...l2, mismatchWarning: true });
  assert.equal(locked.targetingStage, "L1");
  assert.equal(locked.eligibleNextStage, null);
  assert.ok(locked.targeting.includes("pain-point-long-tail"));
  assert.throws(() => paidExpansion({ ...l2, metrics }));
});

test("paid expansion preserves the 30 percent L3 threshold and evaluates terminal readiness", () => {
  const facts = { stage: "L3", mismatchWarning: false, priorPerformanceStable: true,
    metrics: { categoryConversionAmongLeaders: true, repeatCustomerContributionPct: 30, blendedROASHealthy: true } };
  assert.equal(paidExpansion(facts).eligibleNextStage, "L4");
  assert.equal(paidExpansion({ ...facts, metrics: { ...facts.metrics, repeatCustomerContributionPct: 29.9 } }).eligibleNextStage, null);
  const terminal = paidExpansion({ ...facts, stage: "L4",
    metrics: { categoryAndMindShareRemainLeading: true, premiumBasketOrCrossCategoryRepeat: true } });
  assert.equal(terminal.eligibleNextStage, null);
  assert.equal(terminal.recommendation, "maintain-current-stage");
});

test("physical sampling needs evidence on all four scores and one unrepairable weak dimension vetoes a high total", () => {
  const scored = score => ({ score, canImprove: true, observation: "Comparable listings observed in the trial." });
  const facts = { imageSearchDifferentiation: scored(3), lightManufacturing: scored(4), packagingPremium: scored(4), communitySharing: scored(4) };
  assert.match(samplePotential(facts).basis, /模型填写的判断/);
  assert.match(triage({}).basis, /模型填写的判断/);
  assert.deepEqual(samplePotential(facts).trialUnits, [5, 20]);
  assert.equal(samplePotential({ ...facts, imageSearchDifferentiation: scored(2) }).recommendation, "improve-or-test");
  assert.equal(samplePotential(Object.fromEntries(Object.keys(facts).map(k => [k, scored(2)]))).recommendation, "avoid-premium-route");
  const override = { ...facts, lightManufacturing: scored(5), packagingPremium: scored(5), communitySharing: scored(5),
    imageSearchDifferentiation: { ...scored(1), canImprove: false } };
  assert.equal(samplePotential(override).total, 16);
  assert.equal(samplePotential(override).recommendation, "veto");
  assert.throws(() => samplePotential({ ...facts, lightManufacturing: { ...scored(5), observation: "  " } }));
  assert.throws(() => samplePotential({ ...facts, packagingPremium: scored(6) }));
});

test("CMO intake delivers routine work at every stage and raises each classified risk once", () => {
  const facts = { completedCampaigns: 0, productiveConversations: 0, experienced: false, risk: "routine", response: "initial" };
  assert.deepEqual(intakeDecision(facts), { stage: "new", action: "deliver" });
  assert.equal(intakeDecision({ ...facts, productiveConversations: 3 }).stage, "building");
  assert.equal(intakeDecision({ ...facts, completedCampaigns: 4 }).stage, "partner");
  for (const risk of ["paid-expansion", "public-response", "cold-incentives", "global-repositioning"]) {
    assert.equal(intakeDecision({ ...facts, risk }).action, "object-once");
    assert.equal(intakeDecision({ ...facts, risk, response: "awaiting-confirmation" }).action, "await-user");
    assert.equal(intakeDecision({ ...facts, risk, response: "confirmed" }).action, "deliver");
  }
  assert.equal(intakeDecision({ ...facts, risk: "unsupported-consumer-threat", response: "explicit-skip" }).action, "decline-threat");
  assert.throws(() => intakeDecision({ ...facts, completedCampaigns: -1 }));
});

test("prior consent follows market and medium, and an unchecked allow says so", () => {
  const promo = { purpose: "promotion", permission: "no-explicit-consent", consumptionFraction: null };
  for (const [market, medium] of [["us", "sms"], ["us", "voice"], ["eu", "email"], ["eu", "sms"], ["uk", "email"], ["eu", "voice"]])
    assert.equal(check({ ...promo, market, medium }).reason, "consent-required", market + " " + medium);
  assert.equal(check({ ...promo, market: "eu", medium: "email", softOptIn: true }).action, "allow");
  assert.equal(check({ ...promo, market: "us", medium: "sms", softOptIn: true }).reason, "consent-required");
  assert.deepEqual(check({ ...promo, market: "us", medium: "email" }), { action: "allow", reason: "passed-contact-gates" });
  assert.equal(check(promo).warning, "consent-not-checked-provide-market-and-medium");
  assert.equal(check({ ...promo, market: "us" }).warning, "consent-not-checked-provide-market-and-medium");
  assert.equal(check({ ...promo, permission: "explicit-consent" }).warning, undefined);
  assert.equal(check({ ...promo, permission: "unsubscribed", market: "us", medium: "email" }).reason, "unsubscribed");
  assert.throws(() => check({ market: "mars" }));
  assert.throws(() => check({ softOptIn: "yes" }));
});

test("replies to a waiting customer skip quiet hours and caps; outreach does not", () => {
  const late = { purpose: "customer-service", localHour: 23, sentToday: 5 };
  assert.equal(check({ ...late, initiatedByCustomer: true }).action, "allow");
  assert.equal(check(late).reason, "quiet-hours");
  assert.equal(check({ ...late, purpose: "logistics", initiatedByCustomer: true }).reason, "quiet-hours");
});

test("a stricter daily cap of one or two is accepted", () => {
  assert.equal(check({ dailyLimit: 1, sentToday: 1 }).reason, "daily-cap");
  assert.equal(check({ dailyLimit: 2, sentToday: 1 }).action, "allow");
  assert.throws(() => check({ dailyLimit: 0 }));
});

test("equivalent CN channels require consent and unmodeled combinations stay unchecked", () => {
  const promo = { purpose: "promotion", permission: "no-explicit-consent" };
  for (const medium of ["sms", "voice"]) {
    assert.deepEqual(check({ ...promo, market: "cn", medium, softOptIn: true }),
      check({ ...promo, channel: "cn-" + medium }));
  }
  for (const [market, medium] of [["other", "email"], ["eu", "push"], ["cn", "email"], ["us", "other"]]) {
    assert.equal(check({ ...promo, market, medium }).warning, "consent-not-checked-unsupported-market-or-medium");
  }
  assert.equal(check({ ...promo, market: "uk", medium: "sms", softOptIn: true }).warning, undefined);
  assert.equal(check({ ...promo, market: "uk", medium: "sms", softOptIn: true, permission: "unsubscribed" }).action, "suppress");
});
