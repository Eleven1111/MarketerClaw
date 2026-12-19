---
name: mc-analytics
description: 数据分析、三层看板与异常预警
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。分开记录实测、估算与情景输入。

## 严禁模型心算：确定性统计脚本先行

凡涉及实验显著性、样本量、单元经济、CLV 或时间序列异常，**必须先运行零依赖脚本再将结果翻译为业务决策（附 ICE 降序行动项）**：
- **实验与经营计算**（`--mode experiment`）：`node "$SCRIPTS_DIR/calc-marketing.mjs" <ab-test|mde|unit-econ|clv|gpm> [参数]`；**`p_value` 只能译为「若两方案实际无差别，随机出现该差距的概率仅 `{p}%`」，严禁误译为「有 `1-p` 概率结论为真」**；若 `srm.alert == true` 必须立即判定分流异常作废实验。
- **CSV 异常与同期群计算**（`--mode dashboard`）：`node "$SCRIPTS_DIR/analyze-csv.mjs" anomaly <metrics.csv> --date <列> --metric <列> --window 28`（实算近 8 周 `P5/P95` 与 `28d±2σ`）及 `analyze-csv.mjs cohort`。无外部实测基准时标 `[推断]` 并将 ICE Confidence 封顶 5。

## 按场景加载参考与四种交付模式

- **漏斗、归因、预算调配与实验防坑**（输出 `analytics.md`）：读取 `references/ab-testing-attribution.md`（五环节漏斗断裂排查顺序、Last/First/DDA/MER/增量实验/HDYHAU 暗流自报归因对照、CLV 弹性预算跷跷板与六大实验陷阱）。
- **三层健康度看板与异常预警搭建**（输出 `dashboard.md`）：读取 `references/dashboard-alerting.md`（高管/渠道/客户三层指标规格、**社媒「二次传播率 / ≥30 字有效深评占比 / 非活动期自然帖互动中位数」反虚荣三项校准**、有数据 `[实测校准]` vs 无数据 `[经验基线 + 4 周待校准清单]`、IDA 异常响应闭环）。
- **四模式自适应**：快速指标核算（10 行内直给结论）· 单点下滑快诊（先排埋点/口径/周末大促基线假异常）· 三层看板规格书 · 完整漏斗归因与趋势推演（跨多环节系统病灶转交 `mc-diagnose`，战役收官总结转交 `mc-report`）。
