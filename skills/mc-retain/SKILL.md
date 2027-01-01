---
name: mc-retain
description: 诊断注册激活、复购、流失、补货时机与客单价，制定客户分层策略。消息编排用 mc-automation。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 严禁心算分位数与促销毛利（确定性脚本先行）

1. **有订单 CSV 时必跑实算**（`--mode segmentation`）：运行 `node "$SCRIPTS_DIR/analyze-csv.mjs" rfm <orders.csv> --customer <列> --date <列> --amount <列>` 与 `analyze-csv.mjs cohort <orders.csv> ... [--channel <列>] [--sku <列>] [--margin-pct <毛利%>]`，直接获取五分位阈值、各群 GMV 占比、防右删失毛利 Cohort 矩阵、入口钩子 SKU 排行与按复购间隔中位数估计的 **75%–120% 补货窗**。先确认同品有自然复购，再按规格与实际用量校准。超期转召回复核，周期未知则延后。
2. **促销与 CLV 双重护栏核算**（`--mode promotion` / `economics`）：复购未成熟时只看首单贡献与回本天数，成熟后再用 `calc-marketing.mjs clv`。运行 `calc-marketing.mjs unit-econ` 与 `skill-requirements.mjs promotion <offer.json>`，核验工具内置的三条促销预算规则——**促销后毛利率 ≥ 正常毛利 70%、赠品成本 ≤ 增量收入 30%、包邮补贴 ≤ 订单毛利 15%**。
3. **按需加载两份核心参考**：① `references/rfm-aov-playbook.md`（F 维内容递进律、购后不应期与微惊喜权、历史折扣校准与赠品工程四维矩阵、订阅防流失）；② `references/behavior-stage-incentives.md`（早期 5 认知杠杆 vs 后期 5 行为杠杆、双行为环拆解与反暗黑模式红线）。

## 四大留存与提客单执行模块

1. **量化分群与高危挽回**：优先抢救高价值流失预警（Cannot Lose Them，人工 1v1 诊断而非群发神券）；无历史 CSV 时采用四段过渡分群并标 `[推断]`。
2. **F 维内容递进与双行为环**：随购买频次 `F=1 → F≥4` 从「首用 3 分钟微胜利指南」递进至「工艺审美 → 新品共创 → 圈层私享特权」，**防止把高价值铁杆客洗成唯折扣客**；设购后 2–48h 防反悔不应期与一线客服 5%–10% 免批微惊喜池；断档召回坚持无羞耻重启（严禁未活跃扣分或清零羞辱）。
3. **AOV 提升与赠品工程**：组合 `125%–130%` 阶梯包邮、互补套装与四维高感知赠品；按同品历史促销校准折扣，比较直降、赠品与服务权益的每人净贡献。
4. **订阅双轨防流失**：监控使用健康度（跌超 50% 主动提供降档或跳过当月 Skip-a-Month）与续费透明提醒，严禁隐藏续费或拉高退订门槛。

## 注册激活与首次价值体验（`--mode activation`）

成稿按「注册队列、首次价值、观察窗口、流失、验证动作」分别独占一行，使用「字段名：具体内容」。按稳定匿名用户 ID 取首次注册并过滤未满观察窗口的新用户（防右删失偏差），可用 `node "$SCRIPTS_DIR/activation.mjs" events.json` 计算成熟队列激活率与中位数激活耗时。
