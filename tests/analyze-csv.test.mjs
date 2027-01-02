import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { parseDelimited, analyzeRfm, analyzeAnomaly, analyzeCohort } from "../scripts/analyze-csv.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "scripts", "analyze-csv.mjs");

test("parseDelimited handles quoted commas, escaped quotes, and TSV", () => {
  const csv = 'customer_id,note,amount\n"u1","tea, ""oolong""",120.5\n"u2","plain",80\n';
  const rows = parseDelimited(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].note, 'tea, "oolong"');
  assert.equal(rows[1].amount, "80");

  const tsv = "date\tvalue\n2026-10-01\t100\n2026-10-02\t110\n";
  assert.equal(parseDelimited(tsv)[1].value, "110");
});

test("analyzeRfm segments customers by real quintiles and computes GMV shares", () => {
  const rows = [
    // Champions: recent, frequent, high spend
    { customer_id: "c1", order_date: "2026-11-28", amount: "500" },
    { customer_id: "c1", order_date: "2026-11-20", amount: "400" },
    { customer_id: "c1", order_date: "2026-11-10", amount: "350" },
    { customer_id: "c2", order_date: "2026-11-27", amount: "450" },
    { customer_id: "c2", order_date: "2026-11-15", amount: "450" },
    // Mid-tier
    { customer_id: "c3", order_date: "2026-10-15", amount: "180" },
    { customer_id: "c3", order_date: "2026-09-20", amount: "150" },
    // At risk / hibernating: old, low freq/spend
    { customer_id: "c4", order_date: "2026-05-01", amount: "60" },
    { customer_id: "c5", order_date: "2026-04-10", amount: "45" },
    // High spend long ago (At Risk)
    { customer_id: "c6", order_date: "2026-05-10", amount: "600" },
    { customer_id: "c6", order_date: "2026-04-15", amount: "500" },
  ];
  const res = analyzeRfm(rows, { refDate: "2026-11-30" });
  assert.equal(res.total_customers, 6);
  assert.equal(res.total_gmv, 3685);
  assert.ok(res.repeat_purchase_rate_pct > 60);
  assert.ok(res.segments.some((s) => s.segment.includes("Champions")));
  const pctSum = res.segments.reduce((s, b) => s + b.gmv_pct, 0);
  assert.ok(Math.abs(pctSum - 100) < 0.2, `GMV shares should sum to ~100%, got ${pctSum}`);
});

test("analyzeAnomaly flags a sharp CVR drop beyond 28d mean - 2*sigma", () => {
  const rows = [];
  for (let i = 1; i <= 29; i++) {
    const day = String(i).padStart(2, "0");
    // Stable around 2.5 ± 0.1
    const val = i % 2 === 0 ? 2.55 : 2.45;
    rows.push({ date: `2026-10-${day}`, cvr: String(val) });
  }
  rows.push({ date: "2026-10-30", cvr: "0.9" });

  const res = analyzeAnomaly(rows, { dateCol: "date", metricCol: "cvr", windowDays: 28 });
  assert.equal(res.points, 30);
  assert.equal(res.latest.outside_p5_p95, true);
  assert.ok(res.anomaly_count >= 1);
  const last = res.anomalies[res.anomalies.length - 1];
  assert.equal(last.date, "2026-10-30");
  assert.equal(last.direction, "drop");
  assert.equal(last.severity, "critical");
});

test("CLI runs both rfm and anomaly on real CSV files", () => {
  const dir = mkdtempSync(join(tmpdir(), "mc-csv-"));
  try {
    const orders = join(dir, "orders.csv");
    writeFileSync(
      orders,
      "customer_id,order_date,amount\nu1,2026-11-29,300\nu1,2026-11-10,200\nu2,2026-08-01,80\nu3,2026-11-25,150\n"
    );
    const rRfm = spawnSync("node", [CLI, "rfm", orders, "--ref-date", "2026-11-30"], { encoding: "utf-8" });
    assert.equal(rRfm.status, 0, rRfm.stderr);
    assert.equal(JSON.parse(rRfm.stdout).total_customers, 3);

    const metrics = join(dir, "daily.csv");
    const lines = ["date,roas"];
    for (let i = 1; i <= 15; i++) lines.push(`2026-11-${String(i).padStart(2, "0")},${i % 2 ? 3.1 : 2.9}`);
    lines.push("2026-11-16,1.1");
    writeFileSync(metrics, lines.join("\n") + "\n");
    const rAnom = spawnSync("node", [CLI, "anomaly", metrics, "--metric", "roas"], { encoding: "utf-8" });
    assert.equal(rAnom.status, 0, rAnom.stderr);
    assert.ok(JSON.parse(rAnom.stdout).anomaly_count >= 1);
    const weekly = spawnSync("node", [CLI, "anomaly", metrics, "--metric", "roas", "--seasonal-period", "7"], { encoding: "utf8" });
    assert.equal(weekly.status, 0, weekly.stderr);
    assert.match(JSON.parse(weekly.stdout).warning, /同星期/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("blank numeric cells are skipped instead of coerced to zero, flat baselines catch total outages, and reverse dates are sorted", () => {
  // Blank amount in RFM must be skipped
  const rfm = analyzeRfm([
    { customer_id: "c1", order_date: "2026-10-01", amount: "100" },
    { customer_id: "c1", order_date: "2026-10-05", amount: "" },
    { customer_id: "c2", order_date: "2026-10-02", amount: "200" },
  ]);
  assert.equal(rfm.skipped_rows, 1);
  assert.equal(rfm.repeat_purchase_rate_pct, 0);
  assert.equal(rfm.ref_date, "2026-10-02");

  // Flat baseline (std=0) followed by drop to 0 must fire critical anomaly
  const flatRows = [];
  for (let i = 1; i <= 8; i++) flatRows.push({ date: `2026-10-0${i}`, value: "100" });
  flatRows.push({ date: "2026-10-09", value: "0" });
  flatRows.push({ date: "2026-10-10", value: "" }); // blank value skipped, not 0
  const flatRes = analyzeAnomaly(flatRows);
  assert.equal(flatRes.skipped_rows, 1);
  assert.equal(flatRes.anomaly_count, 1);
  assert.equal(flatRes.anomalies[0].date, "2026-10-09");
  assert.equal(flatRes.anomalies[0].severity, "critical");
  assert.equal(flatRes.anomalies[0].zero_variance_shift, true);

  // Reverse-chronological CSV must be sorted chronologically before rolling baseline & latest
  const revRows = [
    { date: "2026-10-10", value: "10" },
    { date: "2026-10-09", value: "100" },
    { date: "2026-10-08", value: "102" },
    { date: "2026-10-07", value: "99" },
    { date: "2026-10-06", value: "101" },
    { date: "2026-10-05", value: "100" },
    { date: "2026-10-04", value: "98" },
    { date: "2026-10-03", value: "101" },
    { date: "2026-10-02", value: "100" },
    { date: "2026-10-01", value: "101" },
  ];
  const revRes = analyzeAnomaly(revRows);
  assert.equal(revRes.latest.date, "2026-10-10");
  assert.equal(revRes.latest.value, 10);
  const lastAnom = revRes.anomalies[revRes.anomalies.length - 1];
  assert.equal(lastAnom.date, "2026-10-10");
  assert.equal(lastAnom.direction, "drop");
  assert.equal(lastAnom.severity, "critical");
});

test("analyzeCohort computes retention matrix without right-censoring distortion, cumulative LTV, repurchase window, and first-touch channels", () => {
  // Intentionally unsorted order rows spanning 2026-09 .. 2026-11
  const rows = [
    // Cohort 2026-09 (2 customers: c1 organic, c2 ads)
    { customer_id: "c1", order_date: "2026-11-10", amount: "150", channel: "email" }, // M2 repeat (later channel must not overwrite first-touch)
    { customer_id: "c1", order_date: "2026-09-05", amount: "100", channel: "organic" }, // M0 first-touch
    { customer_id: "c1", order_date: "2026-09-05", amount: "50", channel: "organic" }, // same-day split order: counts in M0 LTV, M0 retention stays <=100%, ignored in interval days
    { customer_id: "c1", order_date: "2026-10-05", amount: "120", channel: "email" }, // M1 repeat (+30d)
    { customer_id: "c2", order_date: "2026-09-12", amount: "80", channel: "ads" }, // M0 only (churned)
    // Cohort 2026-10 (2 customers: c3 organic, c4 ads)
    { customer_id: "c3", order_date: "2026-10-01", amount: "200", channel: "organic" },
    { customer_id: "c3", order_date: "2026-11-10", amount: "180", channel: "organic" }, // M1 repeat (+40d)
    { customer_id: "c4", order_date: "2026-10-20", amount: "90", channel: "ads" }, // M0 only
    // Cohort 2026-11 (1 customer: c5 ads — M1 not yet elapsed in dataset!)
    { customer_id: "c5", order_date: "2026-11-15", amount: "110", channel: "ads" },
    // Blank amount row must be skipped
    { customer_id: "c2", order_date: "2026-10-20", amount: "", channel: "ads" },
  ];

  const res = analyzeCohort(rows, { channelCol: "channel", maxMonths: 6 });
  assert.equal(res.total_customers, 5);
  assert.equal(res.total_orders, 9);
  assert.equal(res.skipped_rows, 1);
  assert.equal(res.total_gmv, 1080);
  assert.equal(res.overall_repeat_rate_pct, 40); // c1 & c3
  assert.deepEqual(res.date_range, { start: "2026-09-05", end: "2026-11-15" });

  // Cohorts sorted chronologically; right-censoring guard omits unobserved future offsets
  assert.deepEqual(
    res.cohorts.map((c) => c.cohort),
    ["2026-09", "2026-10", "2026-11"]
  );
  const sep = res.cohorts[0];
  assert.equal(sep.size, 2);
  assert.deepEqual(sep.retention_pct, { M0: 100, M1: 50, M2: 50 }); // c1 same-day double order does NOT make M0 > 100
  assert.deepEqual(sep.cum_ltv, { M0: 115, M1: 175, M2: 250 }); // (100+50+80)/2=115, +120/2=175, +150/2=250

  const oct = res.cohorts[1];
  assert.deepEqual(Object.keys(oct.retention_pct), ["M0", "M1"]); // M2 not yet elapsed -> omitted
  assert.deepEqual(oct.retention_pct, { M0: 100, M1: 50 });

  const nov = res.cohorts[2];
  assert.deepEqual(Object.keys(nov.retention_pct), ["M0"]); // M1 not yet elapsed -> omitted

  // Positive intervals: c1 (30d, 36d), c3 (40d) -> sorted [30, 36, 40], median 36d
  assert.equal(res.repurchase_intervals_days.interval_count, 3);
  assert.equal(res.repurchase_intervals_days.median_days, 36);
  assert.deepEqual(res.repurchase_intervals_days.suggested_replenishment_window_days, [27, 43.2]);

  // Channel attribution uses first-touch channel; M1 retention excludes right-censored c5
  assert.equal(res.channels.length, 2);
  const organic = res.channels.find((c) => c.channel === "organic");
  const ads = res.channels.find((c) => c.channel === "ads");
  assert.equal(organic.customers, 2);
  assert.equal(organic.m1_eligible_customers, 2);
  assert.equal(organic.m1_retention_pct, 100);
  assert.equal(ads.customers, 3);
  assert.equal(ads.m1_eligible_customers, 2); // c5 (Nov) excluded from M1 denominator
  assert.equal(ads.m1_retention_pct, 0);
});

test("analyzeCohort handles all-one-time buyers without NaN and CLI cohort exits cleanly", () => {
  const oneTimers = analyzeCohort([
    { customer_id: "u1", order_date: "2026-10-01", amount: "100" },
    { customer_id: "u2", order_date: "2026-10-02", amount: "150" },
  ]);
  assert.equal(oneTimers.repurchase_intervals_days.interval_count, 0);
  assert.equal(oneTimers.repurchase_intervals_days.median_days, null);
  assert.equal(oneTimers.repurchase_intervals_days.suggested_replenishment_window_days, null);
  assert.equal(oneTimers.channels, null);

  const dir = mkdtempSync(join(tmpdir(), "mc-cohort-"));
  try {
    const csv = join(dir, "orders.csv");
    writeFileSync(
      csv,
      "customer_id,order_date,amount,source\nu1,2026-09-01,100,xhs\nu1,2026-10-05,120,wechat\nu2,2026-09-10,80,douyin\n"
    );
    const r = spawnSync("node", [CLI, "cohort", csv, "--channel", "source", "--max-months", "3"], {
      encoding: "utf-8",
    });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.cohorts[0].retention_pct.M1, 50);
    assert.equal(out.channels.find((c) => c.channel === "xhs").m1_retention_pct, 100);

    const bad = spawnSync("node", [CLI, "cohort", csv, "--max-months", "0"], { encoding: "utf-8" });
    assert.notEqual(bad.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("analyzeCohort prevents refunds/zero rows from inflating retention, treats same-day splits as single-day purchase, and keeps local timestamps in calendar month", () => {
  const res = analyzeCohort(
    [
      // u1: Jan 1 02:00:00 local datetime must stay in 2026-01 (not drift to 2025-12), then full refund in Feb
      { customer_id: "u1", order_date: "2026-01-01 02:00:00", amount: "¥100", channel: "ads" },
      { customer_id: "u1", order_date: "2026-02-01 10:00:00", amount: "-100", channel: "ads" },
      // u2: Jan purchase + $0 warranty/cancelled row in Feb (must NOT count as M1 retention or repeat)
      { customer_id: "u2", order_date: "2026-01-12", amount: "$80", channel: "organic" },
      { customer_id: "u2", order_date: "2026-02-12", amount: "0", channel: "organic" },
      // u3: same-day split orders ONLY (no later repeat -> repeat_rate must stay 0%)
      { customer_id: "u3", order_date: "2026-01-20", amount: "60", channel: "organic" },
      { customer_id: "u3", order_date: "2026-01-20", amount: "40", channel: "organic" },
    ],
    { channelCol: "channel" }
  );

  assert.equal(res.total_customers, 3);
  assert.equal(res.total_orders, 4); // 1 (u1) + 1 (u2) + 2 (u3); excludes refund and zero row
  assert.equal(res.refund_rows, 1);
  assert.equal(res.zero_amount_rows, 1);
  assert.equal(res.total_gmv, 180); // 100 - 100 + 80 + 60 + 40 = 180
  assert.equal(res.overall_repeat_rate_pct, 0);
  assert.equal(res.repurchase_intervals_days.interval_count, 0);
  assert.equal(res.repurchase_intervals_days.median_days, null);

  // All 3 customers bucket cleanly into 2026-01; M1 is observable (Feb refund existed) with 0% retention & net LTV drop
  assert.equal(res.cohorts.length, 1);
  assert.equal(res.cohorts[0].cohort, "2026-01");
  assert.equal(res.date_range.start, "2026-01-01");
  assert.deepEqual(res.cohorts[0].retention_pct, { M0: 100, M1: 0 });
  assert.deepEqual(res.cohorts[0].cum_ltv, { M0: 93.33, M1: 60 }); // M0: 280/3=93.33, M1: (280-100)/3=60
  assert.equal(res.risk_customers.negative_or_zero_net_customers, 1); // u1 fully refunded -> net 0
  assert.equal(res.risk_customers.high_refund_customers, 1); // u1 refund ratio 100% >= 50%
});

test("analyzeCohort supports --margin-pct contribution-margin LTV and --sku gateway SKU ranking via API & CLI", () => {
  const rows = [
    // Gateway SKU starter-kit: c1 repeats -> high LTV
    { customer_id: "c1", order_date: "2026-09-01", amount: "100", sku: "starter-kit", channel: "xhs" },
    { customer_id: "c1", order_date: "2026-10-05", amount: "200", sku: "refill-pack", channel: "wechat" },
    // Gateway SKU clearance-tee: c2 one-time low LTV
    { customer_id: "c2", order_date: "2026-09-10", amount: "50", sku: "clearance-tee", channel: "ads" },
  ];
  const res = analyzeCohort(rows, { skuCol: "sku", channelCol: "channel", marginPct: 40 });
  assert.equal(res.margin_pct, 40);
  assert.equal(res.total_contribution_margin, 140); // 350 * 0.4
  assert.deepEqual(res.cohorts[0].cum_margin_ltv, { M0: 30, M1: 70 }); // M0: 75*0.4=30, M1: 175*0.4=70
  assert.equal(res.gateway_skus.length, 2);
  const starter = res.gateway_skus.find((s) => s.sku === "starter-kit");
  const clearance = res.gateway_skus.find((s) => s.sku === "clearance-tee");
  assert.equal(starter.avg_ltv, 300);
  assert.equal(starter.avg_margin_ltv, 120);
  assert.equal(starter.m1_retention_pct, 100);
  assert.equal(clearance.avg_margin_ltv, 20);
  assert.equal(clearance.m1_retention_pct, 0);

  const dir = mkdtempSync(join(tmpdir(), "mc-cohort-sku-"));
  try {
    const csv = join(dir, "orders.csv");
    writeFileSync(
      csv,
      "customer_id,order_date,amount,sku\nc1,2026-09-01,100,starter-kit\nc1,2026-10-05,200,refill-pack\nc2,2026-09-10,50,clearance-tee\n"
    );
    const r = spawnSync("node", [CLI, "cohort", csv, "--sku", "sku", "--margin-pct", "40"], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.equal(parsed.total_contribution_margin, 140);
    assert.equal(parsed.gateway_skus[0].sku, "starter-kit");

    const badMargin = spawnSync("node", [CLI, "cohort", csv, "--margin-pct", "0"], { encoding: "utf-8" });
    assert.notEqual(badMargin.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("RFM counts positive orders only, applies refunds independent of file order and isolates nonpositive net spend", () => {
  const rows = parseDelimited("customer_id,order_date,amount\na,2026-02-01,-50\nb,2026-01-01,100\na,2026-01-01,50\nb,2026-02-01,-20\nc,2026-02-01,-40\nb,2026-03-01,0\n");
  const r = analyzeRfm(rows);
  assert.equal(r.total_customers, 2);
  assert.equal(r.total_gmv, 80);
  assert.equal(r.repeat_purchase_rate_pct, 0);
  assert.deepEqual(r.quintile_cutoffs.recency_days_p20_p80, [31, 31, 31, 31]);
  assert.equal(r.refund_rows, 3);
  assert.equal(r.zero_amount_rows, 1);
  assert.ok(r.segments.some(s => s.segment.includes("退款") && s.customers === 1));
  assert.throws(() => analyzeRfm(rows.slice(0, 1)));
});

test("RFM and cohort exclude fully refunded buyers from repeat rates and quintiles, and orphan refunds do not shift ref_date", () => {
  const rows = [
    { customer_id: "c1", order_date: "2026-12-01", amount: "100" },
    { customer_id: "c1", order_date: "2026-12-05", amount: "100" },
    { customer_id: "c1", order_date: "2026-12-06", amount: "-200" },
    { customer_id: "c2", order_date: "2026-12-01", amount: "50" },
    { customer_id: "c3", order_date: "2026-12-01", amount: "80" },
    { customer_id: "c4", order_date: "2026-12-01", amount: "120" },
    { customer_id: "c5", order_date: "2026-12-01", amount: "200" },
    { customer_id: "prior_period_orphan", order_date: "2026-12-31", amount: "-50" },
  ];
  const rfm = analyzeRfm(rows);
  assert.equal(rfm.ref_date, "2026-12-06");
  assert.equal(rfm.net_positive_customers, 4);
  assert.equal(rfm.repeat_purchase_rate_pct, 0);
  assert.deepEqual(rfm.quintile_cutoffs.frequency_p20_p80, [1, 1, 1, 1]);
  assert.equal(rfm.quintile_cutoffs.monetary_p20_p80[0], 68);

  const cohort = analyzeCohort([
    ...rows,
    { customer_id: "prior_period_orphan", order_date: "2027-01-15", amount: "-50" },
  ]);
  assert.equal(cohort.date_range.end, "2026-12-06");
  assert.equal(cohort.overall_repeat_rate_pct, 0);
  assert.equal(cohort.repurchase_intervals_days.interval_count, 0);
  assert.deepEqual(Object.keys(cohort.cohorts[0].retention_pct), ["M0"]);

  // A buyer who purchases in M0 and M1 then refunds 100% must not inflate M1 retention.
  const refundedM1 = analyzeCohort([
    { customer_id: "u1", order_date: "2026-10-01", amount: "100" },
    { customer_id: "u1", order_date: "2026-11-05", amount: "100" },
    { customer_id: "u1", order_date: "2026-11-10", amount: "-200" },
    { customer_id: "u2", order_date: "2026-10-02", amount: "100" },
  ]);
  assert.equal(refundedM1.cohorts[0].retention_pct.M1, 0);
  assert.equal(refundedM1.overall_repeat_rate_pct, 0);
});

test("weekly anomaly baseline follows calendar weekdays even with a missing day", () => {
  const rows = Array.from({ length: 34 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
    value: i === 33 ? 98 : i % 7 >= 5 ? 140 : 100,
  })).filter((_, i) => i !== 20);
  const r = analyzeAnomaly(rows, { seasonalPeriod: 7 });
  assert.equal(r.anomaly_count, 1);
  assert.equal(r.anomalies[0].baseline_mean, 140);
  assert.equal(r.anomalies[0].direction, "drop");
  assert.throws(() => analyzeAnomaly(rows, { seasonalPeriod: 2.5 }));
});
