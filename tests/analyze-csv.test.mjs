import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { parseDelimited, analyzeRfm, analyzeAnomaly } from "../scripts/analyze-csv.mjs";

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
