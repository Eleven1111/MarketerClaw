// Review the scope and lineage of a proposed action. No extra files or approvals are created.
const text = value => typeof value === "string" && Boolean(value.trim());
const normalize = value => text(value) ? value.trim().normalize("NFKC").toLowerCase() : "";
const aliases = new Map([["中国", "cn"], ["中国大陆", "cn"], ["日本", "jp"], ["美国", "us"], ["英国", "gb"]]);
const market = value => aliases.get(normalize(value)) ?? normalize(value);
const kinds = {
  "market-entry": ["transaction", "experiment", "behavior"],
  pricing: ["transaction", "experiment"],
  ranking: ["transaction", "experiment", "behavior"],
  "traffic-forecast": ["analytics", "experiment"],
  budget: ["experiment", "ledger"],
};
const inputs = [
  { id: "orders", label: "增量订单", unit: "orders", kind: "experiment" },
  { id: "margin-fen", label: "单笔贡献分", unit: "fen", kind: "ledger" },
  { id: "cost-fen", label: "新增成本分", unit: "fen", kind: "ledger" },
];

function validPeriod(value) {
  if (!text(value) || !/^\d{4}-\d\d-\d\d\/\d{4}-\d\d-\d\d$/.test(value)) return false;
  const dates = value.split("/");
  return dates[0] <= dates[1] && dates.every(d => Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d));
}

function compareScope(target, scope, label, issues) {
  if (![target, scope].every(s => text(s?.market) && text(s.channel) && validPeriod(s.period))) {
    issues.push(label + " 需要核实适用范围，请分别提供目标和证据的市场、渠道及有效起止日期");
    return;
  }
  for (const [key, name, clean] of [["market", "市场", market], ["channel", "渠道", normalize], ["period", "期间", normalize]]) {
    if (clean(target[key]) !== clean(scope[key])) issues.push(label + " " + name + "与任务目标不符");
  }
}

// A budget or saturation stop is not itself proof of coverage, nor a veto on a strong small sample.
export function researchLimits(status, { originCount, byId }) {
  const minimum = ["deep", "exhaustive"].includes(status.level) ? 2 : 1;
  const incomplete = status.action !== "stop";
  const directional = originCount < minimum || byId.size < minimum || (status.belowTarget && text(status.stopReason));
  const issues = [];
  if (incomplete) issues.push("研究未完成，已查 " + status.rounds + " 轮，" + status.level + " 至少 " +
    status.budget.minRounds + " 轮" + (status.missing.length ? "，尚缺" + status.missing.join("、") : ""));
  if (directional) issues.push("独立来源或论断不足，或已提前停止，仅供方向参考");
  for (const gap of status.branchGaps) {
    if (gap.critical) issues.push("关键问题 " + gap.id + " 尚未解决（" + gap.state + "）" + (gap.reason ? "，" + gap.reason : ""));
  }
  return { incomplete, directional, issues, target: status.target };
}

function checkProofs(claim, { target, sourceById, rows }, issues) {
  const { id, proofs, use } = claim;
  compareScope(target, claim.scope, id, issues);
  if (!Array.isArray(proofs) || !proofs.length) {
    issues.push(id + " 缺少直接依据，请补充原文定位、证据类型及来源编号");
    return;
  }
  const origins = new Set();
  for (const proof of proofs) {
    const source = sourceById.get(proof?.source);
    if (!source || !claim.sources.includes(proof.source) || !text(proof.at) || !kinds[use].includes(proof.kind)) {
      issues.push(id + " 需要与用途相符的依据类型、原文定位和本论断的来源");
      continue;
    }
    if (source.scope !== undefined) compareScope(target, source.scope, proof.source, issues);
    if (proof.scope !== undefined) compareScope(target, proof.scope, id + " 原文", issues);
    if (proof.refundMature === false || source.refundMature === false) issues.push(id + " 退款观察期未结束");
    if (source.kind !== undefined && source.kind !== proof.kind) issues.push(id + " 依据类型与来源记录不符");
    if (proof.row !== undefined && !rows.get(proof.row)?.sources.includes(proof.source)) {
      issues.push(id + " 数值行与原文来源不符");
    }
    origins.add(normalize(source.origin));
  }
  if (claim.grade === "B" && origins.size < 2) issues.push(id + " 需要两个独立原始出处的直接依据");
}

function budgetValues(claim, { rows, decisions }, issues) {
  const proofs = Array.isArray(claim.proofs) ? claim.proofs : [];
  // The original three IDs also allow a diagnostic comparison of legacy rows. Missing proofs still hold adoption.
  const values = inputs.map(({ id, label, unit, kind }, i) => {
    const row = rows.get(id);
    if (!row || row.metric !== "other" || row.kind !== "measured" || !Number.isSafeInteger(row.value)
      || row.value < 0 || (i === 2 && row.value === 0)) {
      issues.push(label + " 需要单一、有效的实测整数行 " + id + "，区间或估算不能直接采用");
      return;
    }
    const links = proofs.filter(p => p?.row === id);
    if (row.sources.some(s => !claim.sources.includes(s) || !links.some(p => p.source === s && p.kind === kind))
      || links.some(p => p.kind !== kind || (p.unit !== undefined && p.unit !== unit))) {
      issues.push(label + " 行的来源、依据或单位不符，请核对 " + id);
    }
    return row.value;
  });
  if (!decisions.some(d => d.use === "budget" && inputs.every(input => d.rows.includes(input.id)))) {
    issues.push("请把三项实测行绑定到同一条 budget 决策");
  }
  return values;
}

function net(values) {
  const [orders, margin, cost] = values;
  const gross = orders * margin;
  if (values.every(Number.isSafeInteger) && Number.isSafeInteger(gross) && cost > 0) return gross - cost;
}

// The action detector already located the verb. Reusing its slice keeps aliases in sync.
// A bare number, foreign currency, percentage or range cannot be compared to one amount in fen.
function checkAmount(sentence, cost, issues) {
  const firstDigit = sentence.search(/\d/);
  if (firstDigit < 0 || /[,，|]/.test(sentence.slice(0, firstDigit))) return;
  const prefix = sentence.slice(0, firstDigit).trimEnd();
  const match = sentence.slice(firstDigit).match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(万元|元|分|万|块|CNY|RMB)?/iu);
  const [, whole, decimal = "", unit] = match;
  const rest = sentence.slice(firstDigit + match[0].length);
  const currency = /(?:¥|人民币|RMB|CNY)$/i.test(prefix);
  if ((!unit && !currency) || /(?:[-–—~$€£]|USD|JPY|EUR)$/i.test(prefix) ||
    /^(?:[.\d%～~–—-]|,\d|至\s*\d|到\s*\d|美元|日元|美金|万|亿)/u.test(rest.trimStart())) {
    issues.push("请核实投放金额和币种，使用与台账可比的单一金额");
    return;
  }
  const digits = unit === "分" ? 0 : unit?.startsWith("万") ? 6 : 2;
  const fen = Number(whole.replaceAll(",", "") + decimal.padEnd(digits, "0"));
  if (decimal.length > digits || !Number.isSafeInteger(fen) || fen !== cost) {
    issues.push("投放金额正文 " + match[0].trim() + "，台账新增成本 " + cost + " 分，请核对口径");
  }
}

function reviewBudget(fields, matches, ledger, issues) {
  const stated = inputs.map(({ label }) => {
    const raw = fields.get(label)?.replace(/\s*\[E\d+\]\s*/g, "").trim();
    return raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
  });
  const draftNet = net(stated);
  if (draftNet === undefined) issues.push("请填写非负整数的增量订单、单笔贡献分和大于零的新增成本分，金额以分计");
  const budgets = matches.filter(m => m.use === "budget");
  const claims = new Set(budgets.flatMap(m => m.claims));
  let measured;
  for (const claim of claims) measured = budgetValues(claim, ledger, issues);
  const value = measured && net(measured);
  if (measured) {
    for (const [i, { label }] of inputs.entries()) {
      if (Number.isSafeInteger(stated[i]) && measured[i] !== undefined && stated[i] !== measured[i]) {
        issues.push(label + "正文 " + stated[i] + "，台账 " + measured[i]);
      }
    }
    if (value === undefined) issues.push("请补齐三项可安全复算的台账整数");
    if (budgets.length > 1) issues.push("有多个投放动作，请逐个方案复核");
    if (measured[2] !== undefined) {
      for (const { text } of budgets) checkAmount(text, measured[2], issues);
    }
  }
  if ((value ?? draftNet) <= 0) issues.push("增量净贡献未超过零，暂缓投放");
  return value;
}

export function reviewSupport(matches, fields, ledger, issues) {
  const uses = [...new Set(matches.map(m => m.use))];
  if (ledger) issues.push(...ledger.issues);
  const checked = new Set();
  for (const { use, claims, text } of matches) {
    if (use === "market-entry" && ledger?.target?.market) {
      const named = text.match(/(?:进军|进入|开拓)\s*([^，,。！？；;|\n]{1,14}?)市场/u)?.[1];
      if (named && market(named) !== market(ledger.target.market)) issues.push("建议进入的市场与任务目标不符");
    }
    for (const claim of claims) {
      if (checked.has(claim)) continue;
      checked.add(claim);
      checkProofs(claim, ledger, issues);
    }
  }
  const netContribution = uses.includes("budget") ? reviewBudget(fields, matches, ledger, issues) : undefined;
  return { ok: !issues.length, uses, issues: [...new Set(issues)], netContribution };
}
