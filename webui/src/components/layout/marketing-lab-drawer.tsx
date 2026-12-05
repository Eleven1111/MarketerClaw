"use client";

import { useEffect, useState } from "react";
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
  break_even_roas: number;
  max_cpa_at_target: number;
  target_roas: number;
  profitable_before_ads: boolean;
}

const SAMPLE_BAD_COPY = `【新品首发】全网第一款100%根治熬夜暗沉的精华液！
国家级专利配方，7天彻底逆龄，买一送一仅限今日！
点击下方链接立刻抢购，错过等一年！{当前年份}爆款推荐。`;

const SAMPLE_CSV = `date,spend,gmv,orders,clicks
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
  const [returnPct, setReturnPct] = useState(8);
  const [targetMarginPct, setTargetMarginPct] = useState(15);
  const [econResult, setEconResult] = useState<UnitEconResult | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);

  // CSV tab state
  const [csvText, setCsvText] = useState("");
  const [csvMetric, setCsvMetric] = useState("spend");
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvAnomalyResult | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  const csvColumns = csvText.trim()
    ? (csvText.trim().split(/\r?\n/)[0] || "")
        .split(",")
        .map((c) => c.trim())
        .filter((c) => c && !/date|day|time|日期/i.test(c))
    : [];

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
    const timer = setTimeout(async () => {
      try {
        setCalcError(null);
        const res = await fetch("/api/tools", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tool: "unit-econ",
            params: {
              price,
              cogs,
              shipping,
              platformPct,
              returnPct,
              targetMarginPct,
            },
          }),
        });
        const data = await res.json();
        if (res.ok && data.result) {
          setEconResult(data.result as UnitEconResult);
        } else {
          setCalcError(data.error || "参数无效");
        }
      } catch {
        setCalcError("计算失败");
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [open, tab, price, cogs, shipping, platformPct, returnPct, targetMarginPct]);

  if (!open) return null;

  const runComplianceScan = async (textOverride?: string) => {
    const content = textOverride ?? copyText;
    if (!content.trim()) return;
    setScanning(true);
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
    const metric = metricOverride ?? csvMetric;
    if (!text.trim()) return;
    setCsvLoading(true);
    setCsvError(null);
    try {
      const res = await fetch("/api/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tool: "csv-anomaly",
          csvText: text,
          params: { metric },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCsvError(data.error || "CSV 分析失败，请检查表头列名与数值格式");
      } else {
        setCsvResult(data.result as CsvAnomalyResult);
      }
    } catch {
      setCsvError("分析失败，请重试");
    } finally {
      setCsvLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      setCsvText(text);
      const firstLine = text.split(/\r?\n/)[0] || "";
      const cols = firstLine.split(",").map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 2 && cols[1]) {
        setCsvMetric(cols[1]);
      }
    };
    reader.readAsText(file);
  };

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
            <div className="flex items-center gap-2">
              <span className="editorial-label text-vermilion">MARKETING LAB</span>
              <span className="rounded-full bg-verdigris-soft px-2 py-0.5 font-mono text-[10px] text-verdigris">
                0 Token · 本地秒出
              </span>
            </div>
            <h2 className="mt-1 font-serif text-[22px] font-semibold text-ink">
              营销即用工具箱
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
                { id: "compliance", label: "发前合规体检" },
                { id: "calculator", label: "投流盈亏算账" },
                { id: "csv", label: "CSV 异常诊断" },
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
                  粘贴任意小红书/公众号/详情页文案，立刻用 MarketerClaw 确定性合规引擎查广告法违禁词、AI 套话与未替换占位符。
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCopyText(SAMPLE_BAD_COPY);
                    runComplianceScan(SAMPLE_BAD_COPY);
                  }}
                  className="shrink-0 rounded-full border border-hairline bg-paper px-3 py-1 text-[11.5px] text-ink-muted hover:border-vermilion hover:text-vermilion"
                >
                  试一试违规示例
                </button>
              </div>

              <textarea
                rows={7}
                value={copyText}
                onChange={(e) => setCopyText(e.target.value)}
                placeholder="在此粘贴准备发布的营销文案..."
                className="w-full rounded-2xl border border-hairline bg-paper p-4 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
              />

              <div className="flex items-center justify-end gap-2">
                {copyText && (
                  <button
                    type="button"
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
                  disabled={scanning || !copyText.trim()}
                  className="btn-vermilion"
                >
                  {scanning ? "正在扫描..." : "一键合规体检"}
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
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "rounded-full px-3 py-1 font-mono text-[11px] font-semibold",
                          scanResult.ok
                            ? "bg-verdigris-soft text-verdigris"
                            : "bg-vermilion-soft text-vermilion"
                        )}
                      >
                        {scanResult.ok ? "✓ 合规门禁通过" : `✕ 拦截 ${scanResult.blockerCount} 处高危风险`}
                      </span>
                      {scanResult.warningCount > 0 && (
                        <span className="rounded-full bg-ochre-soft px-2.5 py-1 font-mono text-[11px] text-ochre">
                          {scanResult.warningCount} 条优化提醒
                        </span>
                      )}
                    </div>
                  </div>

                  {scanResult.findings.length === 0 ? (
                    <p className="text-[13px] text-verdigris">
                      未发现广告法违禁词、残留占位符或高风险表述，可直接发布。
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
                              {f.severity === "blocker" ? "阻断" : "提醒"}
                            </span>
                            <span className="font-medium text-ink">{f.category}</span>
                            {f.line && (
                              <span className="font-mono text-[10.5px] text-ink-muted">
                                第 {f.line} 行
                              </span>
                            )}
                          </div>
                          <p className="mt-1 leading-relaxed text-ink-soft">{f.message}</p>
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
                拖动或输入商品单价与成本，实时调用 <code className="font-mono text-ink">calc-marketing.mjs</code> 算出保本 ROAS 与最高可承受获客成本（CPA），投流前心里有底。
              </p>

              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                {[
                  { label: "商品售价 (¥)", value: price, set: setPrice, step: 10 },
                  { label: "商品成本 COGS (¥)", value: cogs, set: setCogs, step: 5 },
                  { label: "履约运费 (¥)", value: shipping, set: setShipping, step: 1 },
                  { label: "平台扣点 (%)", value: platformPct, set: setPlatformPct, step: 0.5 },
                  { label: "预估退货率 (%)", value: returnPct, set: setReturnPct, step: 1 },
                  { label: "目标净利率 (%)", value: targetMarginPct, set: setTargetMarginPct, step: 1 },
                ].map((field) => (
                  <div key={field.label} className="rounded-2xl border border-hairline bg-paper p-3">
                    <label className="block text-[11px] font-medium text-ink-muted">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      step={field.step}
                      value={field.value}
                      onChange={(e) => field.set(Number(e.target.value))}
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

              {econResult && (
                <div className="rounded-2xl border border-hairline bg-obsidian p-5 text-white">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/50">
                      UNIT ECONOMICS · 投流护栏
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono text-[10.5px]",
                        econResult.profitable_before_ads
                          ? "bg-verdigris/25 text-emerald-300"
                          : "bg-vermilion/30 text-red-300"
                      )}
                    >
                      {econResult.profitable_before_ads ? "广告前盈利健康" : "广告前已亏损"}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">保本 ROAS</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-white">
                        {econResult.break_even_roas ?? "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">目标 ROAS</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-amber-300">
                        {econResult.target_roas ?? "—"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">最高可承受 CPA</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-emerald-300">
                        ¥{econResult.max_cpa_at_target}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/5 p-3">
                      <p className="text-[11px] text-white/55">单单贡献毛利</p>
                      <p className="mt-1 font-serif text-[26px] font-semibold text-white">
                        ¥{econResult.contribution_margin}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3.5 text-[12px] leading-relaxed text-white/65">
                    扣除 {returnPct}% 退货后的有效净营收为 <strong className="text-white">¥{econResult.effective_revenue_after_returns}</strong>，贡献毛利率 <strong className="text-white">{econResult.contribution_margin_pct}%</strong>。投放期间只要单客获客成本低于 <strong className="text-emerald-300">¥{econResult.max_cpa_at_target}</strong>，就能保住 {targetMarginPct}% 的目标净利率。
                  </p>
                </div>
              )}
            </div>
          )}

          {tab === "csv" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-ink-muted">
                  上传或粘贴每日投放/GMV 报表 CSV，自动识别异常暴涨或断崖下跌。
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCsvText(SAMPLE_CSV);
                      setCsvMetric("spend");
                      runCsvAnalysis(SAMPLE_CSV);
                    }}
                    className="rounded-full border border-hairline bg-paper px-3 py-1 text-[11.5px] text-ink-muted hover:border-ink hover:text-ink"
                  >
                    载入示例报表
                  </button>
                  <label className="cursor-pointer rounded-full border border-hairline bg-paper px-3 py-1 text-[11.5px] font-medium text-ink hover:border-ink">
                    选择 CSV 文件
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="editorial-label shrink-0">监测指标</label>
                {csvColumns.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {csvColumns.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => {
                          setCsvMetric(col);
                          if (csvText.trim()) runCsvAnalysis(csvText, col);
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1 font-mono text-[11.5px] transition",
                          csvMetric === col
                            ? "border-ink bg-ink text-paper-card"
                            : "border-hairline bg-paper text-ink-muted hover:text-ink"
                        )}
                      >
                        {col}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={csvMetric}
                    onChange={(e) => setCsvMetric(e.target.value)}
                    placeholder="spend / gmv / orders"
                    className="w-48 rounded-xl border border-hairline bg-paper px-3 py-1.5 font-mono text-[12px] text-ink focus:border-ink focus:outline-none"
                  />
                )}
              </div>

              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="date,spend,gmv,orders&#10;2026-11-01,1200,4800,16"
                className="w-full rounded-2xl border border-hairline bg-paper p-3.5 font-mono text-[12px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => runCsvAnalysis()}
                  disabled={csvLoading || !csvText.trim()}
                  className="btn-vermilion"
                >
                  {csvLoading ? "正在诊断..." : "开始异常诊断"}
                </button>
              </div>

              {csvError && (
                <div className="rounded-xl border border-vermilion/30 bg-vermilion-soft px-4 py-2.5 text-[12.5px] text-vermilion">
                  {csvError}
                </div>
              )}

              {csvResult && (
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
                          : "✓ 数据走势健康平稳"}
                      </span>
                      <span className="text-[12px] text-ink-muted">
                        指标 <strong className="font-mono text-ink">{csvResult.metric}</strong> · 共分析 {csvResult.points} 天数据
                      </span>
                    </div>
                  </div>

                  {/* Summary Metric Cards */}
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-hairline bg-paper-card p-3">
                      <p className="text-[11px] text-ink-muted">日常中位数 (P50)</p>
                      <p className="mt-1 font-serif text-[20px] font-semibold text-ink">
                        {csvResult.recent_56d_percentiles
                          ? Number(csvResult.recent_56d_percentiles.p50).toLocaleString()
                          : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-hairline bg-paper-card p-3">
                      <p className="text-[11px] text-ink-muted">正常波动区间</p>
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
                              <strong className="text-ink">{Number(item.value).toLocaleString()}</strong>，明显偏离日常基线均值{" "}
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
                      所有日期均处于正常波动范围内，暂无异常预警。你可以点击上方其他指标标签（如 gmv、orders）继续排查。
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
