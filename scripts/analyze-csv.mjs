#!/usr/bin/env node
/**
 * analyze-csv.mjs — Zero-dependency CSV/TSV analyzer for CRM RFM quintile
 * segmentation (mc-retain / mc-community), cohort retention & LTV analysis
 * (mc-retain / mc-analytics), and time-series anomaly detection (mc-analytics / mc-report).
 *
 * Subcommands:
 *   rfm     <file.csv> [--customer customer_id] [--date order_date] [--amount amount] [--ref-date YYYY-MM-DD]
 *   cohort  <file.csv> [--customer customer_id] [--date order_date] [--amount amount] [--channel channel] [--sku sku] [--margin-pct num] [--max-months 6]
 *   anomaly <file.csv> [--date date] [--metric value] [--window 28] [--seasonal-period 7]
 *
 * Dependencies: none (Node built-in fs/url/path only).
 */

import { readFileSync, existsSync, realpathSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";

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
  const refunds = new Map();
  const refundMaxTs = new Map();
  let refundRows = 0;
  let zeroAmountRows = 0;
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
    if (amt === 0) {
      zeroAmountRows++;
      continue;
    }
    if (amt < 0) {
      refundRows++;
      refunds.set(id, (refunds.get(id) ?? 0) + amt);
      if (ts > (refundMaxTs.get(id) ?? -Infinity)) refundMaxTs.set(id, ts);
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

  // Only refunds tied to active customers in this dataset advance the implicit refDate;
  // orphan refunds for prior-period buyers must not shift recency.
  for (const [id, rTs] of refundMaxTs.entries()) {
    if (customers.has(id) && rTs > maxTs) maxTs = rTs;
  }

  const refTs = refDate ? Date.parse(refDate) : maxTs;
  if (Number.isNaN(refTs)) throw new Error(`Invalid refDate: ${refDate}`);

  const list = [...customers.entries()].map(([id, c]) => ({
    id,
    recencyDays: Math.max(0, Math.round((refTs - c.lastTs) / 86_400_000)),
    frequency: c.frequency,
    monetary: c.monetary + (refunds.get(id) ?? 0),
  }));

  const activeList = list.filter((c) => c.monetary > 0);
  const quintilePool = activeList.length > 0 ? activeList : list;
  const rSorted = quintilePool.map((c) => c.recencyDays).sort((a, b) => a - b);
  const fSorted = quintilePool.map((c) => c.frequency).sort((a, b) => a - b);
  const mSorted = quintilePool.map((c) => c.monetary).sort((a, b) => a - b);

  const quintiles = (arr) => [0.2, 0.4, 0.6, 0.8].map((p) => round(percentile(arr, p), 2));
  const rCuts = quintiles(rSorted);
  const fCuts = quintiles(fSorted);
  const mCuts = quintiles(mSorted);

  const totalCustomers = list.length;
  const totalGmv = list.reduce((s, c) => s + c.monetary, 0);
  const repeatCustomers = activeList.filter((c) => c.frequency >= 2).length;

  const segMap = new Map();
  for (const c of list) {
    const r = scoreQuintile(c.recencyDays, rCuts, true); // lower recency days = higher score
    const f = scoreQuintile(c.frequency, fCuts, false);
    const m = scoreQuintile(c.monetary, mCuts, false);
    const seg = c.monetary <= 0 ? "退款后净额非正" : classifyRfm(r, f, m);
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
    net_positive_customers: activeList.length,
    skipped_rows: skippedRows,
    refund_rows: refundRows,
    zero_amount_rows: zeroAmountRows,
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
  { dateCol = "date", metricCol = "value", windowDays = 28, seasonalPeriod = 0 } = {}
) {
  if (!Number.isSafeInteger(windowDays) || windowDays < 1) throw new Error("windowDays must be a positive integer");
  if (![0, 7].includes(seasonalPeriod) || (seasonalPeriod && windowDays < 21)) {
    throw new Error("seasonalPeriod must be 0 or 7 (weekly comparison needs at least 21 window days)");
  }
  const series = [];
  let skippedRows = 0;
  for (const row of rows) {
    const d = String(row[dateCol] ?? "").trim();
    const ts = seasonalPeriod ? parseCalendarDate(d)?.dayTs ?? NaN : Date.parse(d);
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
  const byDay = new Map();
  let latestBaselineSize = 0;
  for (let i = 0; i < series.length; i++) {
    let baselineSlice;
    if (seasonalPeriod) {
      // Compare the same local weekday. Missing dates must not shift the cycle.
      const day = series[i].ts / 86_400_000;
      if (byDay.has(day)) throw new Error("Weekly comparison requires one observation per day");
      byDay.set(day, values[i]);
      baselineSlice = [];
      for (let lag = seasonalPeriod; lag <= windowDays && day - lag >= series[0].ts / 86_400_000; lag += seasonalPeriod) {
        if (byDay.has(day - lag)) baselineSlice.push(byDay.get(day - lag));
      }
      latestBaselineSize = baselineSlice.length;
      if (latestBaselineSize < 3) continue;
    } else {
      baselineSlice = values.slice(Math.max(0, i - windowDays), i);
      if (baselineSlice.length < Math.min(7, windowDays)) continue;
    }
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
    seasonal_period: seasonalPeriod,
    ...(seasonalPeriod && latestBaselineSize < 3
      ? { warning: "最新日期在窗口内不足 3 个同星期历史值，未对该日期判异" } : {}),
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

function parseCalendarDate(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|\s|T)/);
  if (m) {
    const year = Number(m[1]);
    const monthIdx = Number(m[2]) - 1;
    const day = Number(m[3]);
    const dayTs = Date.UTC(year, monthIdx, day);
    const check = new Date(dayTs);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== monthIdx ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    const ym = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
    const dayStr = `${ym}-${String(day).padStart(2, "0")}`;
    return { dayTs, year, monthIdx, monthIndex: year * 12 + monthIdx, ym, dayStr };
  }
  const ts = Date.parse(s);
  if (Number.isNaN(ts)) return null;
  const dt = new Date(ts);
  const year = dt.getUTCFullYear();
  const monthIdx = dt.getUTCMonth();
  const day = dt.getUTCDate();
  const dayTs = Date.UTC(year, monthIdx, day);
  const ym = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
  const dayStr = `${ym}-${String(day).padStart(2, "0")}`;
  return { dayTs, year, monthIdx, monthIndex: year * 12 + monthIdx, ym, dayStr };
}

/**
 * Compute monthly acquisition cohort retention, net cumulative LTV, repurchase
 * intervals (for 75%–120% replenishment windows), and optional first-touch
 * channel breakdown.
 * - Only positive-amount orders (amt > 0) establish cohort membership, retention,
 *   repeat status (requiring >=2 distinct calendar days), and repurchase intervals.
 * - Negative refund rows (amt < 0) adjust net GMV / cumulative LTV for existing
 *   customers without fabricating retention or intervals; zero-amount rows are ignored.
 * - Avoids right-censoring distortion by omitting unobserved future month offsets.
 */
export function analyzeCohort(
  rows,
  {
    customerCol = "customer_id",
    dateCol = "order_date",
    amountCol = "amount",
    channelCol = null,
    skuCol = null,
    marginPct = null,
    maxMonths = 6,
  } = {}
) {
  const maxM = Number(maxMonths);
  if (!Number.isInteger(maxM) || maxM < 1 || maxM > 60) {
    throw new Error(`Invalid maxMonths: ${maxMonths} (expected integer 1..60)`);
  }
  const hasMargin = marginPct !== null && marginPct !== undefined;
  const marginRate = hasMargin ? Number(marginPct) / 100 : null;
  if (hasMargin && (!Number.isFinite(marginRate) || !(marginRate > 0 && marginRate <= 1))) {
    throw new Error(`Invalid marginPct: ${marginPct} (expected number in (0, 100])`);
  }

  const purchasesByCustomer = new Map();
  const refundsByCustomer = new Map();
  let skippedRows = 0;
  let zeroAmountRows = 0;
  let refundRows = 0;
  let totalOrders = 0;
  let totalGmv = 0;
  let minDayTs = Infinity;
  let maxDayTs = -Infinity;
  let maxMonthIndex = -Infinity;

  for (const row of rows) {
    const id = String(row[customerCol] ?? "").trim();
    const parsed = parseCalendarDate(row[dateCol]);
    const rawAmt = String(row[amountCol] ?? "").replace(/[¥$,\s]/g, "");
    const amt = rawAmt === "" ? NaN : Number(rawAmt);
    if (!id || !parsed || !Number.isFinite(amt)) {
      skippedRows++;
      continue;
    }

    if (amt === 0) {
      zeroAmountRows++;
      continue;
    }

    if (amt < 0) {
      refundRows++;
      const list = refundsByCustomer.get(id) ?? [];
      list.push({ ...parsed, amt });
      refundsByCustomer.set(id, list);
      continue;
    }

    if (parsed.dayTs < minDayTs) minDayTs = parsed.dayTs;
    if (parsed.dayTs > maxDayTs) maxDayTs = parsed.dayTs;
    if (parsed.monthIndex > maxMonthIndex) maxMonthIndex = parsed.monthIndex;

    const channel = channelCol ? String(row[channelCol] ?? "").trim() || "(unknown)" : null;
    const sku = skuCol ? String(row[skuCol] ?? "").trim() || "(unknown)" : null;
    totalOrders++;
    totalGmv += amt;

    const list = purchasesByCustomer.get(id) ?? [];
    list.push({ ...parsed, amt, channel, sku });
    purchasesByCustomer.set(id, list);
  }

  if (purchasesByCustomer.size === 0) {
    throw new Error(`No valid positive order rows found (checked columns: ${customerCol}, ${dateCol}, ${amountCol})`);
  }

  // Only refunds tied to customers with positive orders advance date bounds & observable offsets.
  for (const [id, refunds] of refundsByCustomer.entries()) {
    if (!purchasesByCustomer.has(id)) continue;
    for (const r of refunds) {
      if (r.dayTs < minDayTs) minDayTs = r.dayTs;
      if (r.dayTs > maxDayTs) maxDayTs = r.dayTs;
      if (r.monthIndex > maxMonthIndex) maxMonthIndex = r.monthIndex;
    }
  }

  const cohortMap = new Map();
  const channelMap = new Map();
  const skuMap = new Map();
  const intervals = [];
  let repeatCustomerCount = 0;
  let negativeOrZeroNetCustomers = 0;
  let highRefundCustomers = 0;

  const updateDimensionBucket = (map, key, fieldName, first, customerGmv, isRepeat, hasM1Order) => {
    let dBucket = map.get(key);
    if (!dBucket) {
      dBucket = {
        [fieldName]: key,
        customers: 0,
        repeatCustomers: 0,
        m1Eligible: 0,
        m1Retained: 0,
        totalGmv: 0,
        firstOrderGmv: 0,
      };
      map.set(key, dBucket);
    }
    dBucket.customers++;
    if (isRepeat) dBucket.repeatCustomers++;
    if (first.monthIndex + 1 <= maxMonthIndex) {
      dBucket.m1Eligible++;
      if (hasM1Order) dBucket.m1Retained++;
    }
    dBucket.totalGmv += customerGmv;
    dBucket.firstOrderGmv += first.amt;
  };

  for (const [id, orders] of purchasesByCustomer.entries()) {
    orders.sort((a, b) => a.dayTs - b.dayTs);
    const first = orders[0];
    const distinctDayTs = [...new Set(orders.map((o) => o.dayTs))];

    let bucket = cohortMap.get(first.ym);
    if (!bucket) {
      bucket = {
        cohort: first.ym,
        monthIndex: first.monthIndex,
        customers: new Set(),
        repeatCustomers: 0,
        totalGmv: 0,
        activeByOffset: new Map(),
        revByOffset: new Map(),
      };
      cohortMap.set(first.ym, bucket);
    }
    bucket.customers.add(id);

    let grossPurchases = 0;
    const offsets = new Set();
    for (const o of orders) {
      grossPurchases += o.amt;
      const offset = o.monthIndex - first.monthIndex;
      if (offset <= maxM) {
        offsets.add(offset);
        bucket.revByOffset.set(offset, (bucket.revByOffset.get(offset) ?? 0) + o.amt);
      }
    }

    // Apply refunds to net GMV & cumulative LTV without inflating active retention or intervals.
    let customerGmv = grossPurchases;
    let refundAbsTotal = 0;
    const refunds = refundsByCustomer.get(id) ?? [];
    for (const r of refunds) {
      customerGmv += r.amt;
      refundAbsTotal += Math.abs(r.amt);
      totalGmv += r.amt;
      const offset = Math.max(0, r.monthIndex - first.monthIndex);
      if (offset <= maxM) {
        bucket.revByOffset.set(offset, (bucket.revByOffset.get(offset) ?? 0) + r.amt);
      }
    }

    // Keep M0 acquisition membership; require net-positive spend for M1+ retention & repeat status.
    let hasM1Order = false;
    for (const offset of offsets) {
      if (offset > 0 && customerGmv <= 0) continue;
      if (offset === 1) hasM1Order = true;
      let activeSet = bucket.activeByOffset.get(offset);
      if (!activeSet) {
        activeSet = new Set();
        bucket.activeByOffset.set(offset, activeSet);
      }
      activeSet.add(id);
    }

    // Only net-positive buyers count as repeat purchasers and contribute repurchase intervals.
    const isRepeat = customerGmv > 0 && distinctDayTs.length >= 2;
    if (isRepeat) {
      repeatCustomerCount++;
      bucket.repeatCustomers++;
      for (let i = 1; i < distinctDayTs.length; i++) {
        const deltaDays = (distinctDayTs[i] - distinctDayTs[i - 1]) / 86_400_000;
        if (deltaDays > 0) intervals.push(deltaDays);
      }
    }

    if (customerGmv <= 0) negativeOrZeroNetCustomers++;
    if (grossPurchases > 0 && refundAbsTotal / grossPurchases >= 0.5) highRefundCustomers++;

    bucket.totalGmv += customerGmv;

    if (channelCol) {
      updateDimensionBucket(channelMap, first.channel, "channel", first, customerGmv, isRepeat, hasM1Order);
    }
    if (skuCol) {
      updateDimensionBucket(skuMap, first.sku, "sku", first, customerGmv, isRepeat, hasM1Order);
    }
  }

  const cohorts = [...cohortMap.values()]
    .sort((a, b) => a.monthIndex - b.monthIndex)
    .map((b) => {
      const size = b.customers.size;
      const maxObservable = Math.min(maxM, maxMonthIndex - b.monthIndex);
      const retention_pct = {};
      const cum_ltv = {};
      const cum_margin_ltv = hasMargin ? {} : null;
      let runningRev = 0;
      for (let k = 0; k <= maxObservable; k++) {
        const activeCount = b.activeByOffset.get(k)?.size ?? 0;
        runningRev += b.revByOffset.get(k) ?? 0;
        const ltv = runningRev / size;
        retention_pct[`M${k}`] = round((activeCount / size) * 100, 2);
        cum_ltv[`M${k}`] = round(ltv, 2);
        if (hasMargin) cum_margin_ltv[`M${k}`] = round(ltv * marginRate, 2);
      }
      return {
        cohort: b.cohort,
        size,
        total_gmv: round(b.totalGmv, 2),
        avg_ltv: round(b.totalGmv / size, 2),
        ...(hasMargin ? { avg_margin_ltv: round((b.totalGmv / size) * marginRate, 2) } : {}),
        repeat_rate_pct: round((b.repeatCustomers / size) * 100, 2),
        retention_pct,
        cum_ltv,
        ...(hasMargin ? { cum_margin_ltv } : {}),
      };
    });

  intervals.sort((a, b) => a - b);
  const medianDays = intervals.length ? round(percentile(intervals, 0.5), 1) : null;
  const repurchase_intervals_days = {
    interval_count: intervals.length,
    p25_days: intervals.length ? round(percentile(intervals, 0.25), 1) : null,
    median_days: medianDays,
    p75_days: intervals.length ? round(percentile(intervals, 0.75), 1) : null,
    p85_days: intervals.length ? round(percentile(intervals, 0.85), 1) : null,
    suggested_replenishment_window_days:
      medianDays !== null ? [round(medianDays * 0.75, 1), round(medianDays * 1.2, 1)] : null,
  };

  const formatDimension = (map, fieldName) =>
    [...map.values()]
      .map((c) => ({
        [fieldName]: c[fieldName],
        customers: c.customers,
        repeat_customers: c.repeatCustomers,
        repeat_rate_pct: round((c.repeatCustomers / c.customers) * 100, 2),
        m1_eligible_customers: c.m1Eligible,
        m1_retention_pct: c.m1Eligible > 0 ? round((c.m1Retained / c.m1Eligible) * 100, 2) : null,
        total_gmv: round(c.totalGmv, 2),
        avg_ltv: round(c.totalGmv / c.customers, 2),
        ...(hasMargin ? { avg_margin_ltv: round((c.totalGmv / c.customers) * marginRate, 2) } : {}),
        avg_first_order_value: round(c.firstOrderGmv / c.customers, 2),
      }))
      .sort((a, b) => b.total_gmv - a.total_gmv);

  return {
    date_range: {
      start: new Date(minDayTs).toISOString().slice(0, 10),
      end: new Date(maxDayTs).toISOString().slice(0, 10),
    },
    total_customers: purchasesByCustomer.size,
    total_orders: totalOrders,
    refund_rows: refundRows,
    zero_amount_rows: zeroAmountRows,
    skipped_rows: skippedRows,
    total_gmv: round(totalGmv, 2),
    ...(hasMargin
      ? {
          margin_pct: round(marginRate * 100, 2),
          total_contribution_margin: round(totalGmv * marginRate, 2),
        }
      : {}),
    overall_repeat_rate_pct: round((repeatCustomerCount / purchasesByCustomer.size) * 100, 2),
    risk_customers: {
      negative_or_zero_net_customers: negativeOrZeroNetCustomers,
      high_refund_customers: highRefundCustomers,
      high_refund_rate_pct: round((highRefundCustomers / purchasesByCustomer.size) * 100, 2),
    },
    repurchase_intervals_days,
    cohorts,
    channels: channelCol ? formatDimension(channelMap, "channel") : null,
    gateway_skus: skuCol ? formatDimension(skuMap, "sku") : null,
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function getFlag(args, flag, fallback = null) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] ?? fallback : fallback;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]));
  } catch {
    return fileURLToPath(import.meta.url) === resolve(process.argv[1]);
  }
}

if (isMainModule()) {
  const [cmd, file, ...rest] = process.argv.slice(2);
  if (!cmd || !file) {
    process.stderr.write(
      "Usage:\n  analyze-csv.mjs rfm <file.csv> [--customer col] [--date col] [--amount col] [--ref-date YYYY-MM-DD]\n  analyze-csv.mjs cohort <file.csv> [--customer col] [--date col] [--amount col] [--channel col] [--sku col] [--margin-pct num] [--max-months 6]\n  analyze-csv.mjs anomaly <file.csv> [--date col] [--metric col] [--window 28] [--seasonal-period 7]\n"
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
    } else if (cmd === "cohort") {
      const hasMarginFlag = rest.includes("--margin-pct");
      const rawMargin = getFlag(rest, "--margin-pct", null);
      result = analyzeCohort(rows, {
        customerCol: getFlag(rest, "--customer", "customer_id"),
        dateCol: getFlag(rest, "--date", "order_date"),
        amountCol: getFlag(rest, "--amount", "amount"),
        channelCol: getFlag(rest, "--channel", null),
        skuCol: getFlag(rest, "--sku", null),
        marginPct: hasMarginFlag ? (rawMargin === null || rawMargin.trim() === "" ? NaN : Number(rawMargin)) : null,
        maxMonths: Number(getFlag(rest, "--max-months", "6")),
      });
    } else if (cmd === "anomaly") {
      result = analyzeAnomaly(rows, {
        dateCol: getFlag(rest, "--date", "date"),
        metricCol: getFlag(rest, "--metric", "value"),
        windowDays: Number(getFlag(rest, "--window", "28")),
        seasonalPeriod: Number(getFlag(rest, "--seasonal-period", "0")),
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
