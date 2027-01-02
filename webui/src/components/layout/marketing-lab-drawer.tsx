"use client";

import { useEffect, useState } from "react";
import { ReportUpload } from "../report-upload";
import { cn } from "@/lib/utils";

export type LabTab = "compliance" | "calculator" | "csv";

interface MarketingLabDrawerProps {
  open: boolean;
  initialTab?: LabTab;
  onClose: () => void;
}

interface ComplianceFinding {
  severity: "blocker" | "warning";
  category: string;
  message: string;
  matched?: string;
  line?: number;
}

interface ComplianceResult {
  ok: boolean;
  checks?: { structure: string; claims: string; evidence: string };
  blockerCount: number;
  warningCount: number;
  findings: ComplianceFinding[];
}

interface CsvAnomalyItem {
  date: string;
  value: number;
  baseline_mean: number;
  baseline_std: number;
  z_score: number;
  severity: "critical" | "warning" | string;
  direction: "spike" | "drop" | string;
}

interface CsvAnomalyResult {
  metric: string;
  points: number;
  skipped_rows: number;
  warning?: string;
  window_days: number;
  recent_56d_percentiles?: {
    p5: number;
    p50: number;
    p95: number;
  };
  latest?: {
    date: string;
    value: number;
    outside_p5_p95: boolean;
  };
  anomaly_count: number;
  anomalies: CsvAnomalyItem[];
}
interface UnitEconResult {
  price: number;
  effective_revenue_after_returns: number;
  gross_profit: number;
  gross_margin_pct: number;
  contribution_margin: number;
  contribution_margin_pct: number;
  break_even_roas: number | null;
  net_break_even_roas: number | null;
  max_cpa_at_target: number;
  target_roas: number | null;
  net_target_roas?: number | null;
  profitable_before_ads: boolean;
}

const LAB_TITLES = {
  compliance: "发布前风险初筛",
  calculator: "算广告做到多少不亏",
  csv: "上传报表查异常",
};

const SAMPLE_BAD_COPY = `新款保温杯今天开卖，第二件半价！
明天恢复原价，赶紧下单！`;

const SAMPLE_CSV = `日期,广告花费,销售额,订单数,点击次数
2026-11-01,1200,4800,16,420
2026-11-02,1250,4950,17,440
2026-11-03,1180,4700,15,410
2026-11-04,1300,5200,18,455
2026-11-05,1220,4880,16,430
2026-11-06,1280,5100,17,448
2026-11-07,1240,4920,16,435
2026-11-08,2950,3100,10,510`;

export function MarketingLabDrawer({
  open,
  initialTab = "compliance",
  onClose,
}: MarketingLabDrawerProps) {
  const [tab, setTab] = useState<LabTab>(initialTab);

  // Compliance tab state
  const [copyText, setCopyText] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ComplianceResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Calculator tab state
  const [price, setPrice] = useState(299);
  const [cogs, setCogs] = useState(85);
  const [shipping, setShipping] = useState(12);
  const [platformPct, setPlatformPct] = useState(5);
  const [weekly, setWeekly] = useState(false);
  const [returnShipping, setReturnShipping] = useState(0);
  const [scrapPct, setScrapPct] = useState(0);
  const [nonrefundablePaymentPct, setNonrefundablePaymentPct] = useState(0);
  const [returnPct, setReturnPct] = useState(8);
  const [targetMarginPct, setTargetMarginPct] = useState(15);
  const [econResult, setEconResult] = useState<UnitEconResult | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);

  // CSV tab state
  const [csvText, setCsvText] = useState("");
  const [csvMetric, setCsvMetric] = useState("");
  const [csvLoading, setCsvLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvAnomalyResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const headers = csvText.trim().split(/\r?\n/, 1)[0].split(",")
    .map((col) => col.trim().replace(/^"|"$/g, ""));
  const dateColumn = headers.find((col) => /^(date|day|time|日期|时间|统计日期)$/i.test(col));
  const csvColumns = headers.filter((col) => col && col !== dateColumn);
  const selectedMetric = csvColumns.includes(csvMetric) ? csvMetric : csvColumns[0];

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Auto-calculate unit economics whenever inputs change and calculator tab is open
  useEffect(() => {
    if (!open || tab !== "calculator") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setCalcError(null);
        const res = await fetch("/api/tools", {
          signal: controller.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tool: "unit-econ",
            params: {
              price,
              cogs,
              shipping,
              platformPct,
              returnPct, returnShipping, scrapPct, nonrefundablePaymentPct,
              targetMarginPct,
            },
          }),
        });
        const data = await res.json();
        if (res.ok && data.result) {
          setEconResult(data.result as UnitEconResult);
        } else {
          setCalcError("售价要大于 0，成本和运费不能为负，退货率、佣金率和目标利润率应低于 100%，报废与手续费不退比例可填 0–100%。");
        }
      } catch {
        if (!controller.signal.aborted) setCalcError("计算失败，请重试");
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, tab, price, cogs, shipping, platformPct, returnPct, returnShipping, scrapPct, nonrefundablePaymentPct, targetMarginPct]);

  if (!open) return null;

  const runComplianceScan = async (textOverride?: string) => {
    const content = textOverride ?? copyText;
    if (!content.trim()) return;
    setScanning(true);
    setScanResult(null);
    setScanError(null);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, fileName: "copy.md" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setScanError(data.error || "扫描失败");
      } else {
        setScanResult(data as ComplianceResult);
      }
    } catch {
      setScanError("网络错误");
    } finally {
      setScanning(false);
    }
  };

  const runCsvAnalysis = async (csvOverride?: string, metricOverride?: string) => {
    const text = csvOverride ?? csvText;
    const metric = metricOverride ?? selectedMetric;
    const date = csvOverride ? "日期" : dateColumn;
    if (!date || !metric) {
      setCsvError("请检查第一行，至少要有「日期」和一列数字，中间用英文逗号隔开。");
      return;
    }
    if (!text.trim()) return;
    setCsvLoading(true);
    setCsvResult(null);
    setCsvError(null);
    try {
      const res = await fetch("/api/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "csv-anomaly",
          csvText: text,
          params: { metric, date, seasonalPeriod: weekly ? 7 : 0 },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCsvError("请检查日期和所选列的数字格式，并提供至少 8 天的数据。");
      } else {
        setCsvResult(data.result as CsvAnomalyResult);
      }
    } catch {
      setCsvError("分析失败，请重试");
    } finally {
      setCsvLoading(false);
    }
  };

  const csvBusy = importing || csvLoading;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-obsidian/45 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-2xl flex-col border-l border-hairline bg-paper-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-6 py-4">
          <div>
            <span className="editorial-label text-vermilion">营销工具箱</span>
            <h2 className="mt-1 font-serif text-[22px] font-semibold text-ink">
              {LAB_TITLES[tab]}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-muted hover:border-hairline-strong hover:text-ink"
            aria-label="关闭工具箱"
          >
            ✕
          </button>
        </div>

        {/* Tab Bar */}
        <div className="border-b border-hairline bg-paper/60 px-6 py-2.5">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-paper-warm p-1">
            {(
              [
                { id: "compliance", label: "风险初筛" },
                { id: "calculator", label: "算广告保本线" },
                { id: "csv", label: "查报表异常" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={cn(
                  "rounded-xl py-2 text-[12.5px] font-medium transition-all",
                  tab === item.id
                    ? "bg-paper-card text-ink shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto scrollbar-thin px-6 py-5">
          {tab === "compliance" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[13px] text-ink-muted">
                  上传或粘贴标题和正文，截图请先核对识别出的文字。检查后会列出可能有风险的促销和功效表述、套话和忘记替换的内容。
                </p>
                <button
                  type="button"
                  disabled={importing || scanning}
                  onClick={() => {
                    setCopyText(SAMPLE_BAD_COPY);
                    runComplianceScan(SAMPLE_BAD_COPY);
                  }}
                  className="shrink-0 rounded-full border border-hairline bg-paper px-3 py-1 text-[11.5px] text-ink-muted hover:border-vermilion hover:text-vermilion"
                >
                  检查示例文案
                </button>
              </div>

              <ReportUpload material="上传文案或海报截图" disabled={importing || scanning}
                onBusy={setImporting} limit={30000}
                onError={message => {setScanError(message); setScanResult(null);}}
                onImport={text => {setCopyText(text); setScanResult(null);}} />
              <textarea
                rows={7}
                value={copyText}
                aria-label="待检查的文案"
                disabled={importing || scanning}
                onChange={(e) => {
                  setCopyText(e.target.value);
                  setScanResult(null);
                  setScanError(null);
                }}
                placeholder="例如，新款保温杯今天开卖，第二件半价，明天恢复原价！"
                className="w-full rounded-2xl border border-hairline bg-paper p-4 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
              />

              <div className="flex items-center justify-end gap-2">
                {copyText && (
                  <button
                    type="button"
                    disabled={importing || scanning}
                    onClick={() => {
                      setCopyText("");
                      setScanResult(null);
                    }}
                    className="btn-ghost"
                  >
                    清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => runComplianceScan()}
                  disabled={importing || scanning || !copyText.trim()}
                  className="btn-vermilion"
                >
                  {scanning ? "正在扫描..." : "检查文案"}
                </button>
              </div>

              {scanError && (
                <div className="rounded-xl border border-vermilion/30 bg-vermilion-soft px-4 py-3 text-[12.5px] text-vermilion">
                  {scanError}
                </div>
              )}

              {scanResult && (
                <div className="space-y-3 rounded-2xl border border-hairline bg-paper p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={cn(
                          "rounded-full px-3 py-1 font-mono text-[11px] font-semibold",
                          scanResult.ok
                            ? "bg-verdigris-soft text-verdigris"
                            : "bg-vermilion-soft text-vermilion"
                        )}
                      >
                        {scanResult.ok ? "初筛未发现阻断项" : `建议先修改 ${scanResult.blockerCount} 处高风险表述`}
                      </span>
                      {scanResult.checks && (
                        <span className="text-xs text-ink-muted">
                          结构 · {scanResult.checks.structure}　宣称 · {scanResult.checks.claims}　证据 · {scanResult.checks.evidence}
                        </span>
                      )}
                      {scanResult.warningCount > 0 && (
                        <span className="rounded-full bg-ochre-soft px-2.5 py-1 font-mono text-[11px] text-ochre">
                          {scanResult.warningCount} 条待复核提示
                        </span>
                      )}
                    </div>
                  </div>

                  {scanResult.findings.length === 0 ? (
                    <p className="text-[13px] text-verdigris">
                      本次检查没有发现问题。发布前请再核实商品功效、价格和活动条件。
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {scanResult.findings.map((f, idx) => (
                        <div
                          key={idx}
                          className={cn(
                            "rounded-xl border px-3.5 py-2.5 text-[12.5px]",
                            f.severity === "blocker"
                              ? "border-vermilion/30 bg-vermilion-soft/60 text-ink"
                              : "border-ochre/30 bg-ochre-soft/60 text-ink"
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                                f.severity === "blocker"
                                  ? "bg-vermilion text-white"
                                  : "bg-ochre text-white"
                              )}
                            >
                              {f.severity === "blocker" ? "建议修改" : "提醒"}
                            </span>
                            <span className="font-medium text-ink">{f.category === "compliance" ? "宣传风险" : f.category}</span>
                            {f.line && (
                              <span className="font-mono text-[10.5px] text-ink-muted">
                                第 {f.line} 行
                              </span>
                            )}
                          </div>
                          <p className="mt-1 leading-relaxed text-ink-soft">{f.message.includes("reference price and 'back to original price' urgency")
                            ? "「恢复原价」容易让顾客误解优惠幅度。请核实原价依据，或直接写清活动价和截止时间。"
                            : f.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "calculator" && (
            <div className="space-y-5">
              <p className="text-[13px] text-ink-muted">
                把示例数字换成你店里一单的实际金额，下面会自动算出每花 1 元广告费要卖多少钱才能保本。比如想留 15% 的利润，目标利润率就填 15。
              </p>

              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                {[
                  { label: "成交价（元）", value: price, set: setPrice, step: 10 },
                  { label: "进货成本（元）", value: cogs, set: setCogs, step: 5 },
                  { label: "发货运费（元）", value: shipping, set: setShipping, step: 1 },
                  { label: "平台佣金率（%）", value: platformPct, set: setPlatformPct, step: 0.5 },
                  { label: "预计退货率（%）", value: returnPct, set: setReturnPct, step: 1 },
                  { label: "每次退货运费（元）", value: returnShipping, set: setReturnShipping, step: 1 },
                  { label: "退货报废比例（%）", value: scrapPct, set: setScrapPct, step: 1 },
                  { label: "支付手续费不退比例（%）", value: nonrefundablePaymentPct, set: setNonrefundablePaymentPct, step: 1 },
                  { label: "目标利润率（%）", value: targetMarginPct, set: setTargetMarginPct, step: 1 },
                ].map((field) => (
                  <div key={field.label} className="rounded-2xl border border-hairline bg-paper p-3">
                    <label className="block text-[11px] font-medium text-ink-muted">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      step={field.step}
                      value={field.value}
                      aria-label={field.label}
                      onChange={(e) => {
                        field.set(Number(e.target.value));
                        setEconResult(null);
                      }}
                      className="mt-1 w-full bg-transparent font-serif text-[22px] font-semibold text-ink focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              {calcError && (
                <div className="rounded-xl border border-vermilion/30 bg-vermilion-soft px-4 py-2.5 text-[12.5px] text-vermilion">
                  {calcError}
                </div>
              )}

              {econResult && !calcError && (
                <div className="rounded-2xl border border-hairline bg-obsidian p-5 text-white">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/50">
                      每单广告预算估算
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono text-[10.5px]",
                        econResult.profitable_before_ads
                          ? "bg-verdigris/25 text-emerald-300"
                          : "bg-vermilion/30 text-red-300"
                      )}
                    >
                      {econResult.profitable_before_ads ? "扣广告费前有利润" : "没有广告预算空间"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">保本投产比（退货前）</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-white">
                        {econResult.break_even_roas ?? "—"}
                      </p>
                      {econResult.net_break_even_roas != null && (
                        <p className="mt-0.5 font-mono text-[10.5px] text-white/50">
                          净收口径 {econResult.net_break_even_roas}
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">目标投产比（退货前）</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-amber-300">
                        {econResult.target_roas ?? "—"}
                      </p>
                      {econResult.net_target_roas != null && (
                        <p className="mt-0.5 font-mono text-[10.5px] text-white/50">
                          净收口径 {econResult.net_target_roas}
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">达标每单最多花</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-emerald-300">
                        ¥{econResult.max_cpa_at_target}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">广告前每单剩余</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-white">
                        ¥{econResult.contribution_margin}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3.5 text-[12px] leading-relaxed text-white/65">
                    {econResult.break_even_roas
                      ? `每花 1 元广告费，退货前销售额需达到 ${econResult.break_even_roas} 元，折合退货后净收入 ${econResult.net_break_even_roas} 元才能保本。`
                      : "扣除成本后没有利润可用于广告。"}
                    {econResult.target_roas
                      ? `想留 ${targetMarginPct}% 的利润，每单广告费建议控制在 ${econResult.max_cpa_at_target} 元以内。`
                      : "按当前目标，没有额外的广告预算。"}
                    已计入 0.6% 支付手续费，未计入房租、人工和税费。
                  </p>
                </div>
              )}
            </div>
          )}

          {tab === "csv" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-ink-muted">
                  上传或粘贴至少 8 天的报表，每天一行。第一行写「日期」和指标名称。默认对比前 7 天均值。
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-muted">
                <input type="checkbox" checked={weekly} disabled={csvBusy}
                  onChange={e => { setWeekly(e.target.checked); setCsvResult(null); }} />
                对比过去 28 天的同一星期几，至少需要 3 个历史值
              </label>
              <ReportUpload disabled={csvBusy} onBusy={setImporting}
                onError={message => { setCsvError(message); setCsvResult(null); }}
                onImport={text => {
                  setCsvText(text);
                  setCsvMetric("");
                  setCsvResult(null);
                }} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>截图请只保留表格。导入后先核对下方日期和数字，可直接修改。</span>
                <button type="button" disabled={csvBusy} className="underline underline-offset-4 hover:text-ink"
                  onClick={() => {
                    setCsvText(SAMPLE_CSV);
                    setCsvMetric("广告花费");
                    runCsvAnalysis(SAMPLE_CSV, "广告花费");
                  }}>用示例查广告花费</button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="editorial-label shrink-0">想查哪一列</label>
                {csvColumns.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {csvColumns.map((col) => (
                      <button
                        key={col}
                        type="button"
                        disabled={csvBusy}
                        onClick={() => {
                          setCsvMetric(col);
                          runCsvAnalysis(undefined, col);
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1 font-mono text-[11.5px] transition",
                          selectedMetric === col
                            ? "border-ink bg-ink text-paper-card"
                            : "border-hairline bg-paper text-ink-muted hover:text-ink"
                        )}
                      >
                        {col}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs text-ink-muted">导入报表后可选</span>
                )}
              </div>

              <textarea
                rows={7}
                value={csvText}
                aria-label="每日报表"
                disabled={csvBusy}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setCsvResult(null);
                  setCsvError(null);
                }}
                placeholder="日期,广告花费,销售额,订单数&#10;2026-11-01,1200,4800,16&#10;2026-11-02,1250,4950,17"
                className="w-full rounded-2xl border border-hairline bg-paper p-3.5 font-mono text-[12px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => runCsvAnalysis()}
                  disabled={csvBusy || !csvText.trim()}
                  className="btn-vermilion"
                >
                  {csvLoading ? "正在检查…" : "检查异常"}
                </button>
              </div>

              {csvError && (
                <div className="rounded-xl border border-vermilion/30 bg-vermilion-soft px-4 py-2.5 text-[12.5px] text-vermilion">
                  {csvError}
                </div>
              )}

              {csvResult?.warning && <p className="text-sm text-ochre">{csvResult.warning}</p>}
              {csvResult && !weekly && csvResult.points < 8 && (
                <p className="text-sm text-ink-muted">只有 {csvResult.points} 行有效数据。请补足 8 天，前 7 天用来计算平均值。</p>
              )}

              {csvResult && csvResult.points >= 8 && (!csvResult.warning || csvResult.anomaly_count > 0) && (
                <div className="space-y-4 rounded-2xl border border-hairline bg-paper p-5">
                  {/* Verdict Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "rounded-full px-3 py-1 font-mono text-[11px] font-semibold",
                          csvResult.anomaly_count > 0
                            ? "bg-vermilion text-white"
                            : "bg-verdigris text-white"
                        )}
                      >
                        {csvResult.anomaly_count > 0
                          ? `⚠ 发现 ${csvResult.anomaly_count} 处异常波动`
                          : "未发现明显异常"}
                      </span>
                      <span className="text-[12px] text-ink-muted">
                        指标 <strong className="font-mono text-ink">{csvResult.metric}</strong> · 共分析 {csvResult.points} 天数据
                      </span>
                    </div>
                  </div>

                  {/* Summary Metric Cards */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-hairline bg-paper-card p-3">
                      <p className="text-[11px] text-ink-muted">每日中位数</p>
                      <p className="mt-1 font-serif text-[20px] font-semibold text-ink">
                        {csvResult.recent_56d_percentiles
                          ? Number(csvResult.recent_56d_percentiles.p50).toLocaleString()
                          : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-hairline bg-paper-card p-3">
                      <p className="text-[11px] text-ink-muted">常见范围</p>
                      <p className="mt-1 font-mono text-[13px] font-semibold text-ink">
                        {csvResult.recent_56d_percentiles
                          ? `${Math.round(csvResult.recent_56d_percentiles.p5).toLocaleString()} ~ ${Math.round(csvResult.recent_56d_percentiles.p95).toLocaleString()}`
                          : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-hairline bg-paper-card p-3">
                      <p className="text-[11px] text-ink-muted">
                        最新一天 ({csvResult.latest?.date ?? "—"})
                      </p>
                      <p
                        className={cn(
                          "mt-1 font-serif text-[20px] font-semibold",
                          csvResult.latest?.outside_p5_p95 ? "text-vermilion" : "text-verdigris"
                        )}
                      >
                        {csvResult.latest ? Number(csvResult.latest.value).toLocaleString() : "—"}
                      </p>
                    </div>
                  </div>

                  {/* Human-readable Anomaly Explanations */}
                  {csvResult.anomalies && csvResult.anomalies.length > 0 ? (
                    <div className="space-y-2.5">
                      <p className="editorial-label text-vermilion">异常日期明细与排查建议</p>
                      {csvResult.anomalies.map((item, idx) => {
                        const pctDiff =
                          item.baseline_mean > 0
                            ? Math.round(((item.value - item.baseline_mean) / item.baseline_mean) * 100)
                            : 0;
                        const isSpike = item.direction === "spike" || pctDiff >= 0;
                        return (
                          <div
                            key={idx}
                            className="rounded-xl border border-vermilion/30 bg-vermilion-soft/60 p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-vermilion px-2 py-0.5 font-mono text-[10.5px] font-semibold text-white">
                                  {item.severity === "critical" ? "严重异常" : "中度异常"}
                                </span>
                                <span className="font-mono text-[12.5px] font-semibold text-ink">
                                  {item.date}
                                </span>
                              </div>
                              <span className="font-mono text-[12px] font-semibold text-vermilion">
                                {isSpike ? `↑ 异常飙升 +${Math.abs(pctDiff)}%` : `↓ 断崖下跌 -${Math.abs(pctDiff)}%`}
                              </span>
                            </div>
                            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
                              当日 <strong className="font-mono text-ink">{csvResult.metric}</strong> 达到{" "}
                              <strong className="text-ink">{Number(item.value).toLocaleString()}</strong>，此前的平均值为{" "}
                              <strong className="text-ink">{Math.round(item.baseline_mean).toLocaleString()}</strong>。
                              {isSpike
                                ? " 建议立刻核查当日是否放宽了出价/预算、单条素材爆量或数据重复上报。"
                                : " 建议立刻排查投放计划是否被拒审/限流、落地页故障或核心素材衰退。"}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[13px] text-verdigris">
                      从第 8 天起，所选指标没有明显涨跌。可以换一列继续检查。
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
