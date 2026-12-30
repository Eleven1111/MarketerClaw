// The host performs the work. Replay the shared ledger instead of maintaining a second scheduler state.
const roles = ["research", "counter", "followup", "audit"];
const text = s => typeof s === "string" && Boolean(s.trim());
const count = n => Number.isSafeInteger(n) && n >= 0;
const positive = n => count(n) && n > 0;
const open = branch => ["pending", "active"].includes(branch.state);
const parallelism = n => Math.max(1, Math.min(3, n));

function validatePlan({ questions, decision, overturnWhen, totalSteps, parallel = 1, reviewMode = "self" }, level) {
  if (!text(decision) || !text(overturnWhen) || !positive(totalSteps) || !count(parallel)
    || !["independent", "self"].includes(reviewMode) || !Array.isArray(questions)) {
    throw Error("Invalid plan: expected decision, overturnWhen, totalSteps, questions and valid parallel/reviewMode");
  }
  const ids = new Set();
  const assigned = new Set();
  for (const { id, question, role = "research", owner, scope, firstSource, stopWhen, maxSteps, critical = true } of questions) {
    if (![id, question, owner, scope, firstSource, stopWhen].every(text) || ids.has(id) || !positive(maxSteps)
      || !roles.includes(role) || (role !== "research" && assigned.has(role)) || typeof critical !== "boolean") {
      throw Error("Invalid or duplicate plan question, role, owner, scope, firstSource, stopWhen or maxSteps: " + id);
    }
    if (reviewMode === "independent" && ["counter", "audit"].includes(role)
      && questions.some(q => q.id !== id && q.owner.trim() === owner.trim())) {
      throw Error("Independent counter and audit require distinct owners");
    }
    ids.add(id);
    assigned.add(role);
  }
  if (!assigned.has("research") || (["deep", "exhaustive"].includes(level)
    && !(assigned.has("counter") && assigned.has("audit")))) {
    throw Error("Expected research questions and, for deep/exhaustive plans, separate counter and audit tasks");
  }
}

export function planMarkdown(plan, target) {
  const { decision, overturnWhen, parallel = 1, reviewMode = "self", totalSteps, questions } = plan;
  return ["", "## 按问题分工", "", "要做的决定　" + decision, "", "改判条件　" + overturnWhen, "",
    ...([target?.market, target?.channel, target?.period].every(text)
      ? ["目标范围　" + [target.market, target.channel, target.period].join(" · "), ""] : []),
    "总计最多 " + totalSteps + " 步，同时最多 " + parallelism(parallel) + " 路。" +
      (reviewMode === "self" ? "同会话自查。" : "反方和审计独立复核。"), "",
    ...questions.flatMap(q => ["### " + q.id + " · " + (q.role ?? "research") + " · " + q.question, "",
      "- " + q.owner + " 负责，最多 " + q.maxSteps + " 步。",
      "- 范围　" + q.scope, "- 优先查　" + q.firstSource, "- 停止条件　" + q.stopWhen, ""])].join("\n");
}

function available(branches) {
  const pending = branches.filter(open);
  const phase = roles.find(role => pending.some(b => b.role === role));
  return pending.filter(b => b.role === phase);
}

function nextTasks(plan, branches, parallel, remaining) {
  const next = [];
  for (const b of available(branches).slice(0, parallel)) {
    if (!remaining) break;
    const { id, owner, role, maxSteps, stepsUsed } = b;
    const { question, scope, firstSource, stopWhen } = plan.questions.find(q => q.id === id);
    const stepLimit = Math.min(remaining, maxSteps - stepsUsed);
    // Send only this projection to the counter. No lead research, preferred answer or draft.
    next.push({ id, role, owner, question, scope, stepLimit, overturnWhen: plan.overturnWhen,
      ...(role !== "counter" && { firstSource, stopWhen }) });
    remaining -= stepLimit;
  }
  return next;
}

function closeBranch(branch, { state, reason }) {
  if (!branch || !open(branch) || !["stuck", "partial", "skipped", "done"].includes(state)
    || !text(reason) || (state === "done" && !branch.stepsUsed) || (state === "skipped" && branch.stepsUsed)) {
    throw Error("Invalid or already closed branch, state or missing reason");
  }
  if (state === "done" && branch.failedSteps === branch.stepsUsed) throw Error("All attempts failed");
  branch.state = state;
  branch.reason = reason;
}

export function workStatus({ level, plan, queries, closures = [], stopReason }, hostParallel = 3, verifiedSources) {
  if (!count(hostParallel) || !Array.isArray(closures)) throw Error("Invalid parallel limit or closures");
  if (plan !== undefined) validatePlan(plan, level);
  const branches = (plan?.questions ?? []).map(({ id, owner, role = "research", maxSteps, critical = true }) =>
    ({ id, owner, role, maxSteps, critical, stepsUsed: 0, failedSteps: 0, state: "pending", sourceIds: [], findings: [] }));
  const byId = new Map(branches.map(b => [b.id, b]));
  let stepsUsed = 0;
  let failedSteps = 0;
  let unknown = false;
  let cursor = 0;
  let followupRound;
  // A no-call closure is anchored between actual queries and never counts as a round.
  for (let i = 0; i <= queries.length; i++) {
    while (cursor < closures.length && closures[cursor].at === i) {
      const closure = closures[cursor++];
      closeBranch(byId.get(closure.questionId), closure);
    }
    if (i === queries.length) break;
    const { questionId, stepsUsed: steps, failedSteps: failures = 0, state = "active", sources, finding, round } = queries[i];
    if ((plan || steps !== undefined) && !positive(steps) || !count(failures) || failures > (steps ?? 0)
      || !["active", "done", "partial", "stuck"].includes(state) || (questionId !== undefined && !text(questionId))) {
      throw Error("Invalid query stepsUsed, failedSteps, questionId or state");
    }
    unknown ||= steps === undefined;
    stepsUsed += steps ?? 0;
    failedSteps += failures;
    if (!Number.isSafeInteger(stepsUsed)) throw Error("Invalid total stepsUsed");
    if (!plan) continue;
    const branch = byId.get(questionId);
    if (stepsUsed > plan.totalSteps) throw Error("Total step budget exceeded");
    if (!branch || !open(branch)) throw Error("Unknown or closed question: " + questionId);
    const dispatch = nextTasks(plan, branches, parallelism(plan.parallel ?? 1), plan.totalSteps - (stepsUsed - steps));
    const slot = dispatch.find(task => task.id === questionId);
    if (!slot) throw Error("Question outside current dispatch phase or budget: " + questionId);
    if (steps > slot.stepLimit) throw Error("Question step limit exceeded: " + questionId);
    if (branch.role === "followup") {
      followupRound ??= round;
      if (round !== followupRound) throw Error("Only one focused followup round is allowed");
    }
    branch.stepsUsed += steps;
    branch.failedSteps += failures;
    if (state === "done" && branch.failedSteps === branch.stepsUsed) throw Error("All attempts failed");
    branch.state = state === "active" && branch.stepsUsed === branch.maxSteps ? "exhausted" : state;
    if (!open(branch)) branch.reason = finding;
    const verified = verifiedSources[i];
    branch.sourceIds = [...new Set([...branch.sourceIds, ...verified])];
    if (!sources.length || verified.length) branch.findings.push(finding);
    else branch.withdrawn = true;
  }
  if (cursor !== closures.length) throw Error("Invalid branch closure order");
  const totals = { stepsUsed: unknown ? null : stepsUsed, failedSteps: unknown ? null : failedSteps, branches };
  if (!plan) return { ...totals, branchGaps: [], next: [], exhausted: false, remainingSteps: null };
  const remainingSteps = plan.totalSteps - stepsUsed;
  const parallel = Math.min(parallelism(hostParallel), parallelism(plan.parallel ?? 1), plan.questions.length);
  const next = text(stopReason) ? [] : nextTasks(plan, branches, parallel, remainingSteps);
  const pending = branches.some(open);
  for (const b of branches) {
    if (b.withdrawn && !b.sourceIds.length && b.state === "done") {
      b.state = "unverified";
      b.reason = "本路原始依据已失效，请按新原文复核";
    }
  }
  const branchGaps = branches.filter(b => b.state !== "done" && !(b.state === "skipped" && b.role === "followup"))
    .map(({ id, role, state, reason, critical }) => ({ id, role, state, reason: reason ?? "", critical }));
  return { ...totals, totalSteps: plan.totalSteps, remainingSteps, parallel, reviewMode: plan.reviewMode ?? "self",
    exhausted: remainingSteps === 0 || (!pending && branches.some(b => b.state === "exhausted")),
    next, branchGaps, followupRound, pending };
}
