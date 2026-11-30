#!/usr/bin/env node
/**
 * analyze-csv.mjs — Zero-dependency CSV/TSV analyzer for CRM RFM quintile
 * segmentation (mc-retain / mc-community) and time-series anomaly detection
 * (mc-analytics / mc-report).
 *
 * Subcommands:
 *   rfm     <file.csv> [--customer customer_id] [--date order_date] [--amount amount] [--ref-date YYYY-MM-DD]
 *   anomaly <file.csv> [--date date] [--metric value] [--window 28]
 *
 * Dependencies: none (Node built-in fs only).
 */

import { readFileSync, existsSync } from "fs";

/** RFC-4180 CSV/TSV parser supporting quoted commas, escaped quotes, BOM, CRLF. */
export function parseDelimited(text, delimiter = null) {
  const clean = String(text ?? "").replace(/^\uFEFF/, "");
  if (!clean.trim()) return [];
  const firstLine = clean.split(/\r?\n/, 1)[0];
  const sep = delimiter ?? (firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",");

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  if (rows.length < 2) return [];

  const headers = rows[0];
  return rows.slice(1).map((vals) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    return obj;
  });
}

export function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function scoreQuintile(val, cuts, invert = false) {
  // cuts = [q20, q40, q60, q80]
  let score = 5;
  if (val <= cuts[0]) score = 1;
  else if (val <= cuts[1]) score = 2;
  else if (val <= cuts[2]) score = 3;
  else if (val <= cuts[3]) score = 4;
  return invert ? 6 - score : score;
}

function classifyRfm(r, f, m) {
  const fm = (f + m) / 2;
  if (r >= 4 && fm >= 4) return "高价值核心客 (Champions)";
  if (r >= 3 && fm >= 3.5) return "忠诚复购客 (Loyal)";
  if (r >= 4 && fm >= 2 && fm < 4) return "潜力成长客 (Potential Loyalist)";
  if (r === 5 && f === 1) return "新客 (New Customers)";
  if (r === 4 && f === 1) return "首单待激活 (Promising)";
  if (r === 3 && fm >= 2.5 && fm < 3.5) return "需关注活跃下降 (Need Attention)";
  if (r <= 2 && fm >= 4) return "高价值流失预警 (Cannot Lose Them)";
  if (r <= 2 && fm >= 2.5) return "风险流失客 (At Risk)";
  if (r === 2 && fm < 2.5) return "即将休眠 (About to Sleep)";
  return "已休眠/流失 (Hibernating/Lost)";
}

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Compute exact RFM quintiles and segment breakdown from order rows. */
export function analyzeRfm(
  rows,
  { customerCol = "customer_id", dateCol = "order_date", amountCol = "amount", refDate = null } = {}
) {
  const customers = new Map();
  let maxTs = -Infinity;
  let skippedRows = 0;

  for (const row of rows) {
    const id = String(row[customerCol] ?? "").trim();
    const ts = Date.parse(String(row[dateCol] ?? "").trim());
    const rawAmt = String(row[amountCol] ?? "").replace(/[¥$,\s]/g, "");
    const amt = rawAmt === "" ? NaN : Number(rawAmt);
    if (!id || Number.isNaN(ts) || !Number.isFinite(amt)) {
      skippedRows++;
      continue;
    }
    if (ts > maxTs) maxTs = ts;
    const prev = customers.get(id) ?? { lastTs: -Infinity, frequency: 0, monetary: 0 };
    if (ts > prev.lastTs) prev.lastTs = ts;
    prev.frequency += 1;
    prev.monetary += amt;
    customers.set(id, prev);
  }

  if (customers.size === 0) {
    throw new Error(`No valid order rows found (checked columns: ${customerCol}, ${dateCol}, ${amountCol})`);
  }

  const refTs = refDate ? Date.parse(refDate) : maxTs;
  if (Number.isNaN(refTs)) throw new Error(`Invalid refDate: ${refDate}`);

  const list = [...customers.entries()].map(([id, c]) => ({
    id,
    recencyDays: Math.max(0, Math.round((refTs - c.lastTs) / 86_400_000)),
    frequency: c.frequency,
    monetary: c.monetary,
  }));

  const rSorted = list.map((c) => c.recencyDays).sort((a, b) => a - b);
  const fSorted = list.map((c) => c.frequency).sort((a, b) => a - b);
  const mSorted = list.map((c) => c.monetary).sort((a, b) => a - b);

  const quintiles = (arr) => [0.2, 0.4, 0.6, 0.8].map((p) => round(percentile(arr, p), 2));
  const rCuts = quintiles(rSorted);
  const fCuts = quintiles(fSorted);
  const mCuts = quintiles(mSorted);

  const totalCustomers = list.length;
  const totalGmv = list.reduce((s, c) => s + c.monetary, 0);
  const repeatCustomers = list.filter((c) => c.frequency >= 2).length;

  const segMap = new Map();
  for (const c of list) {
    const r = scoreQuintile(c.recencyDays, rCuts, true); // lower recency days = higher score
    const f = scoreQuintile(c.frequency, fCuts, false);
    const m = scoreQuintile(c.monetary, mCuts, false);
    const seg = classifyRfm(r, f, m);
    const bucket = segMap.get(seg) ?? { segment: seg, customers: 0, gmv: 0, orders: 0 };
    bucket.customers += 1;
    bucket.gmv += c.monetary;
    bucket.orders += c.frequency;
    segMap.set(seg, bucket);
  }

  const segments = [...segMap.values()]
    .map((b) => ({
      segment: b.segment,
      customers: b.customers,
      customer_pct: round((b.customers / totalCustomers) * 100, 2),
      gmv: round(b.gmv, 2),
      gmv_pct: totalGmv > 0 ? round((b.gmv / totalGmv) * 100, 2) : 0,
      avg_ltv: round(b.gmv / b.customers, 2),
      avg_orders: round(b.orders / b.customers, 2),
    }))
    .sort((a, b) => b.gmv - a.gmv);

  return {
    ref_date: new Date(refTs).toISOString().slice(0, 10),
    total_customers: totalCustomers,
    skipped_rows: skippedRows,
    total_gmv: round(totalGmv, 2),
    repeat_purchase_rate_pct: round((repeatCustomers / totalCustomers) * 100, 2),
    quintile_cutoffs: {
      recency_days_p20_p80: rCuts,
      frequency_p20_p80: fCuts,
      monetary_p20_p80: mCuts,
    },
    segments,
  };
}

/** Detect anomalies in a daily metric series using rolling 28d mean ± 2σ and 56d P5/P95. */
export function analyzeAnomaly(
  rows,
  { dateCol = "date", metricCol = "value", windowDays = 28 } = {}
) {
  const series = [];
  let skippedRows = 0;
  for (const row of rows) {
    const d = String(row[dateCol] ?? "").trim();
    const ts = Date.parse(d);
    const rawVal = String(row[metricCol] ?? "").replace(/[¥$,%\s]/g, "");
    const val = rawVal === "" ? NaN : Number(rawVal);
    if (!d || Number.isNaN(ts) || !Number.isFinite(val)) {
      skippedRows++;
      continue;
    }
    series.push({ date: d, ts, value: val });
  }
  if (series.length < 3) {
    throw new Error(`Need >= 3 valid rows for anomaly detection (columns: ${dateCol}, ${metricCol})`);
  }

  // Always evaluate in chronological order regardless of CSV row order.
  series.sort((a, b) => a.ts - b.ts);

  const values = series.map((s) => s.value);
  const recent56 = values.slice(-56).sort((a, b) => a - b);
  const p5 = round(percentile(recent56, 0.05), 4);
  const p50 = round(percentile(recent56, 0.5), 4);
  const p95 = round(percentile(recent56, 0.95), 4);

  const anomalies = [];
  for (let i = 0; i < series.length; i++) {
    const start = Math.max(0, i - windowDays);
    const baselineSlice = values.slice(start, i);
    if (baselineSlice.length < Math.min(7, windowDays)) continue;
    const mean = baselineSlice.reduce((s, v) => s + v, 0) / baselineSlice.length;
    const variance =
      baselineSlice.reduce((s, v) => s + (v - mean) ** 2, 0) / baselineSlice.length;
    const std = Math.sqrt(variance);
    const cur = series[i].value;
    if (std === 0) {
      if (cur !== mean) {
        anomalies.push({
          date: series[i].date,
          value: round(cur, 4),
          baseline_mean: round(mean, 4),
          baseline_std: 0,
          z_score: null,
          zero_variance_shift: true,
          severity: "critical",
          direction: cur > mean ? "spike" : "drop",
        });
      }
      continue;
    }
    const z = (cur - mean) / std;
    const absZ = Math.abs(z);
    if (absZ >= 1.5) {
      anomalies.push({
        date: series[i].date,
        value: round(cur, 4),
        baseline_mean: round(mean, 4),
        baseline_std: round(std, 4),
        z_score: round(z, 2),
        severity: absZ >= 2.5 ? "critical" : absZ >= 2.0 ? "alert" : "warn",
        direction: z > 0 ? "spike" : "drop",
      });
    }
  }

  const latest = series[series.length - 1];
  return {
    metric: metricCol,
    points: series.length,
    skipped_rows: skippedRows,
    window_days: windowDays,
    recent_56d_percentiles: { p5, p50, p95 },
    latest: {
      date: latest.date,
      value: round(latest.value, 4),
      outside_p5_p95: latest.value < p5 || latest.value > p95,
    },
    anomaly_count: anomalies.length,
    anomalies,
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function getFlag(args, flag, fallback = null) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, file, ...rest] = process.argv.slice(2);
  if (!cmd || !file) {
    process.stderr.write(
      "Usage:\n  analyze-csv.mjs rfm <file.csv> [--customer col] [--date col] [--amount col] [--ref-date YYYY-MM-DD]\n  analyze-csv.mjs anomaly <file.csv> [--date col] [--metric col] [--window 28]\n"
    );
    process.exit(1);
  }
  if (!existsSync(file)) {
    process.stderr.write(`[analyze-csv] File not found: ${file}\n`);
    process.exit(1);
  }

  try {
    const rows = parseDelimited(readFileSync(file, "utf-8"));
    let result;
    if (cmd === "rfm") {
      result = analyzeRfm(rows, {
        customerCol: getFlag(rest, "--customer", "customer_id"),
        dateCol: getFlag(rest, "--date", "order_date"),
        amountCol: getFlag(rest, "--amount", "amount"),
        refDate: getFlag(rest, "--ref-date", null),
      });
    } else if (cmd === "anomaly") {
      result = analyzeAnomaly(rows, {
        dateCol: getFlag(rest, "--date", "date"),
        metricCol: getFlag(rest, "--metric", "value"),
        windowDays: Number(getFlag(rest, "--window", "28")),
      });
    } else {
      throw new Error(`Unknown subcommand: ${cmd}`);
    }
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } catch (err) {
    process.stderr.write(`[analyze-csv] Error: ${err.message}\n`);
    process.exit(1);
  }
}
