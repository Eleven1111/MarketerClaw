#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMain } from "./is-main.mjs";
import { parseDelimited } from "./analyze-csv.mjs";
import { wilson95 } from "./calc-marketing.mjs";

const hash = data => createHash("sha256").update(data).digest("hex");
const validId = id => typeof id === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id);
const rate = x => Number.isFinite(x) && x >= 0 && x <= 1;

function read(file) {
  const stat = lstatSync(file);
  if (!stat.isFile() || !stat.size || stat.size > 32 * 1024 * 1024) throw Error("需要非空普通文件，最大 32 MiB");
  return readFileSync(file);
}

// Publish a complete file only if no other process has claimed this ID.
function publish(file, value) {
  const temp = file + "." + randomUUID();
  writeFileSync(temp, JSON.stringify(value,null,2)+"\n", {mode:0o600, flag:"wx"});
  try { linkSync(temp,file); } finally { unlinkSync(temp); }
  return value;
}

function checkPlan(plan, now) {
  const { id, prediction, baseline, observe_until, holdout } = plan;
  if (!validId(id) || !["decision","metric","definition","stop_if"].every(k => typeof plan[k] === "string" && plan[k].trim()) ||
      (holdout != null && !(typeof holdout === "string" && holdout.trim()))) throw Error("请核对 id、决策、指标、口径、止损和留出说明");
  if (!rate(baseline) || !Array.isArray(prediction) || prediction.length !== 2 ||
      !prediction.every(rate) || prediction[0] > prediction[1]) throw Error("需要 0–1 基线和有序预测区间");
  if (typeof observe_until !== "string" || !/^\d{4}-\d\d-\d\d$/.test(observe_until) ||
      !Number.isFinite(Date.parse(observe_until)) || new Date(observe_until).toISOString().slice(0,10) !== observe_until ||
      observe_until <= now.toISOString().slice(0,10)) throw Error("观察截止日须为未来的 UTC 日期 YYYY-MM-DD");
}

function resolveRates(plan, csv) {
  const text = csv.toString("utf8").replace(/^\uFEFF/,"").trim();
  const rows = parseDelimited(text);
  if (text.split(/\r?\n/,1)[0] !== "id,metric,observe_until,group,successes,total" ||
      rows.length !== (plan.holdout ? 2 : 1)) throw Error("请按约定 CSV 表头，每个预设组提供一行汇总");
  const rates = new Map();
  const counts = new Map();
  for (const row of rows) {
    if (row.id !== plan.id || row.metric !== plan.metric || row.observe_until !== plan.observe_until ||
        !["test","control"].includes(row.group) || rates.has(row.group)) throw Error("分组重复或数据与计划不一致");
    const {successes, total} = row;
    if (![successes,total].every(v => /^\d+$/.test(v) && Number.isSafeInteger(Number(v))) ||
        Number(total) < 1 || Number(successes) > Number(total)) throw Error("分子、分母须为有效计数");
    const s = Number(successes), n = Number(total);
    rates.set(row.group, s / n);
    counts.set(row.group, { successes: s, total: n });
  }
  if (!rates.has("test")) throw Error("缺少实验组");
  return {
    actual: rates.get("test"),
    control: rates.get("control") ?? null,
    counts: {
      test: counts.get("test"),
      ...(counts.has("control") ? { control: counts.get("control") } : {}),
    },
  };
}

function listPlans(dir, now) {
  const today = now.toISOString().slice(0, 10);
  const plans = [];
  for (const name of readdirSync(dir).filter(f => f.endsWith(".plan.json")).sort()) {
    const id = name.slice(0, -".plan.json".length);
    if (!validId(id)) throw Error("记录名无效");
    const plan = JSON.parse(read(join(dir, name)));
    const resolved = existsSync(join(dir, id + ".result.json"));
    const status = resolved ? "resolved" : today > plan.observe_until ? "ready_to_resolve" : "observing";
    plans.push({
      id: plan.id,
      metric: plan.metric,
      observe_until: plan.observe_until,
      has_holdout: Boolean(plan.holdout),
      status,
    });
  }
  return plans.sort((a, b) => a.observe_until.localeCompare(b.observe_until) || a.id.localeCompare(b.id));
}

function calibrate(dir) {
  const groups = new Map();
  for (const name of readdirSync(dir).filter(f => f.endsWith(".result.json")).sort()) {
    const id = name.slice(0,-".result.json".length);
    if (!validId(id)) throw Error("记录名无效");
    const raw = read(join(dir,id+".plan.json"));
    const plan = JSON.parse(raw);
    const result = JSON.parse(read(join(dir,name)));
    checkPlan(plan,new Date(plan.recorded_at));
    if (plan.id !== id || result.id !== id || result.plan_sha256 !== hash(raw) || !rate(result.actual) ||
        new Date(result.resolved_at).toISOString().slice(0,10) <= plan.observe_until) throw Error("记录不一致，请复核 " + id);
    const key = JSON.stringify([plan.metric,plan.definition]);
    const group = groups.get(key) ?? {metric:plan.metric,definition:plan.definition,resolved:0,hits:0,error:0};
    const [lo,hi] = plan.prediction;
    group.resolved++;
    if (result.actual >= lo && result.actual <= hi) group.hits++;
    group.error += result.actual - (lo+hi)/2;
    groups.set(key,group);
  }
  return Array.from(groups.values(), ({metric,definition,resolved:n,hits,error}) => {
    return {metric, definition, resolved:n, mean_error:error/n, coverage:hits/n, coverage_ci95:wilson95(hits,n)};
  });
}

export function outcome(workspace, args, now = new Date()) {
  const [cmd,arg,csvFile,proofFile] = args;
  const arity = {record:2, resolve:4, calibrate:1, list:1};
  if (!Object.hasOwn(arity,cmd) || args.length !== arity[cmd])
    throw Error("outcome.mjs record plan.json | resolve id rates.csv receipt.txt | calibrate | list");
  let dir = workspace;
  for (const part of [".marketerclaw","outcomes"]) {
    dir = join(dir,part);
    try { mkdirSync(dir,{mode:0o700}); } catch (error) { if (error.code !== "EEXIST") throw error; }
    if (!lstatSync(dir).isDirectory()) throw Error("拒绝链接目录");
  }
  if (cmd === "calibrate") return calibrate(dir);
  if (cmd === "list") return listPlans(dir, now);
  if (cmd === "record") {
    const plan = JSON.parse(read(arg));
    checkPlan(plan,now);
    const {id,decision,metric,definition,baseline,prediction,observe_until,stop_if,holdout=null} = plan;
    return publish(join(dir,id+".plan.json"),{id,decision,metric,definition,baseline,prediction,observe_until,stop_if,holdout,recorded_at:now.toISOString()});
  }
  if (!validId(arg)) throw Error("无效 id");
  const raw = read(join(dir,arg+".plan.json"));
  const plan = JSON.parse(raw);
  checkPlan(plan,new Date(plan.recorded_at));
  if (plan.id !== arg || now.toISOString().slice(0,10) <= plan.observe_until) throw Error("计划不匹配或观察期未结束");
  const csv = read(csvFile), proof = read(proofFile);
  if (csv.equals(proof) || !proof.toString().trim()) throw Error("请单独提供执行凭据");
  const {actual,control,counts} = resolveRates(plan,csv);
  const actual_ci95 = wilson95(counts.test.successes, counts.test.total);
  let control_ci95 = null;
  let difference_ci95 = null;
  let low_sample_warning = null;
  if (control !== null) {
    control_ci95 = wilson95(counts.control.successes, counts.control.total);
    // Newcombe-Wilson hybrid 95% CI for difference of independent proportions (handles 0% / 100% bounds cleanly).
    const [l1, u1] = actual_ci95;
    const [l2, u2] = control_ci95;
    const diff = actual - control;
    difference_ci95 = [
      Math.max(-1, diff - Math.hypot(actual - l1, u2 - control)),
      Math.min(1, diff + Math.hypot(u1 - actual, control - l2)),
    ];
    if (Math.min(counts.test.total, counts.control.total) < 100 ||
        counts.test.successes + counts.control.successes < 30) {
      low_sample_warning = "样本量偏小（单组不足 100 或两组合计转化不足 30），组间差波动大，不宜据此扩量";
    }
  } else if (counts.test.total < 100 || counts.test.successes < 30) {
    low_sample_warning = "样本量偏小（样本不足 100 或转化不足 30），区间较宽，仅供参考";
  }
  return publish(join(dir,arg+".result.json"),{
    id:arg, actual, actual_ci95, control, control_ci95, counts,
    delta_vs_baseline:actual-plan.baseline,
    difference:control === null ? null : actual-control,
    difference_ci95,
    ...(low_sample_warning ? { low_sample_warning } : {}),
    resolved_at:now.toISOString(),
    interpretation:control === null ? "仅相关，不能证明因果" : "仅为组间差，需复核随机化、分流与样本量",
    plan_sha256:hash(raw), csv_sha256:hash(csv), execution_sha256:hash(proof),
  });
}

if (isMain(import.meta.url)) {
  try { console.log(JSON.stringify(outcome(process.env.MC_WORKSPACE || process.cwd(),process.argv.slice(2)),null,2)); }
  catch (error) { console.error(error.message); process.exitCode=1; }
}
