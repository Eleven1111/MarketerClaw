---
name: mc-analytics
description: 核算实验样本量、订单对账、转化漏斗、归因或异常预警。跨环节找病因用 mc-diagnose。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 严禁模型心算：确定性统计脚本先行

凡涉及实验显著性、样本量、单元经济、CLV 或时间序列异常，**必须先运行零依赖脚本再将结果翻译为业务决策（附 ICE 降序行动项）**：
- **转化追踪与对账**（`--mode tracking`）：按 [追踪与对账](references/tracking.md) 区分留资和购买；订单 vs 像素/Webhook 回传差异用 `node "$SCRIPTS_DIR/reconcile-orders.mjs"` 对账，差异未解释前暂停判胜或扩量。
- **实验设计**（`--mode design`）：预先写明假设、随机单位、主指标及分母、护栏指标及容忍线、基线、相对 MDE、每组样本量和停表条件；等分双组转化率用 `node "$SCRIPTS_DIR/calc-marketing.mjs" mde --baseline 0.05 --mde 0.20` 计算样本量。
- **实验与经营计算**（`--mode experiment`）：`node "$SCRIPTS_DIR/calc-marketing.mjs" <ab-test|mde|unit-econ|clv|gpm> [参数]`；等分实验传 `--planned-n-per-group` 对照预定样本量，未到停表时间或样本不足不判胜。**`p_value` 表示「若两方案实际无差别，在检验假设下出现至少如此极端结果的概率」，严禁误译为「有 `1-p` 概率结论为真」**；若 `srm.alert == true` 必须立即判定分流异常作废实验，任一组不足 100 或合计转化不足 30 不判胜。
- **CSV 异常与同期群计算**（`--mode dashboard`）：`node "$SCRIPTS_DIR/analyze-csv.mjs" anomaly <metrics.csv> --date <列> --metric <列> --window 28`（实算近 8 周 `P5/P95` 与 `28d±2σ`）及 `analyze-csv.mjs cohort`。存在周内周期且有足够历史时，显式加 `--seasonal-period 7` 按同星期比较。无外部实测基准时标 `[推断]` 并将 ICE Confidence 封顶 5。

## 按场景加载参考与四种交付模式

- 样本不足、零成交止损或随机留出评估广告增量时，读 [小样本决策](references/small-sample-decisions.md)。
- **漏斗、归因、预算调配与实验防坑**（输出 `analytics.md`）：读取 `references/ab-testing-attribution.md`（五环节漏斗断裂排查顺序、Last/First/DDA/MER/增量实验/HDYHAU 暗流自报归因对照、CLV 弹性预算跷跷板与六大实验陷阱）。
- **三层健康度看板与异常预警搭建**（输出 `dashboard.md`）：读取 `references/dashboard-alerting.md`（高管/渠道/客户三层指标规格、**社媒「二次传播率 / ≥30 字有效深评占比 / 非活动期自然帖互动中位数」反虚荣三项校准**、有数据 `[实测校准]` vs 无数据 `[经验基线 + 4 周待校准清单]`、IDA 异常响应闭环）。
- **四模式自适应**：快速指标核算（10 行内直给结论）· 单点下滑快诊（先排埋点/口径/周末大促基线假异常）· 三层看板规格书 · 完整漏斗归因与趋势推演（跨多环节系统病灶转交 `mc-diagnose`，战役收官总结转交 `mc-report`）。

## 定价与套餐复核

按 `mc-product` 的 `pricing` 输入运行 `node "$SCRIPTS_DIR/pricing-experiment.mjs" experiment.json`。`blocked` 时先排查分流、样本、成本、窗口与护栏，`hold` 时维持原方案，`review` 仅送人工复核。每人净贡献差按原分配人数计算（含未购买者），汇总金额不据此宣称利润显著改善或自动改价。
