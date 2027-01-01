---
name: mc-orchestrate
description: 制定新品上市、渠道预算、广告试投和跨平台战役计划，安排人手与执行顺序。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

比例指标需要复盘时，执行前用 `node "$SCRIPTS_DIR/outcome.mjs" record plan.json` 留存预测区间、口径、观察截止日与止损条件，保留执行凭据交给 mc-report。

## 模式分诊与按需加载参考模块

- 试投、止损或调整预算时，读 [付费投放执行](references/paid-media.md)，将上限、对账和退档条件写入渠道方案。
- **Light 轻量单战役（默认推荐新品上市/大促/单轮作战）**：加载 `references/light-campaign.md`，依次交付 `brief.md`（可用 `skill-contract.mjs --brief-template` 取骨架）→ `strategy.md` → `channel.md`（排布付费动作前必跑 `domain-decisions.mjs paid-expansion` 锁死阶段颗粒度；含抽奖/投票/UGC 互动必过 6 项防崩盘红蓝对抗门禁）。
- **全景客户旅程与复杂业态**：涉及跨触点交接审计、Dark Social/AI 搜索暗流归因、服务故障补救 SLA 或 B2B/PLG/高客单耐用品旅程时，同步加载 `references/customer-journey-blueprint.md`。
- **A / B / C 全链路自主编排**（从零做品牌 / 全链路一条龙）：
  - **A 档（基础层）**：`mc-brand` + `mc-monitor`（有竞品时）→ `mc-insight` + `mc-research`
  - **B 档（产品与内容层）**：A 档 → `mc-selection` + `mc-product`（实物新品时）→ `strategy.md` + `channel.md` → `mc-content` + `mc-kol` → `mc-copy` + `mc-poster`（需海报时）
  - **C 档（增长、双审与复盘）**：B 档 → `mc-seo` + `mc-geo` + `mc-community` + `mc-automation` + `mc-retain`（有复购时）→ `mc-livestream`（直播时）+ `mc-aigc` + `mc-dtc`（出海时）→ **Step 20 `mc-review`** → `mc-analytics` → `mc-report`

## 无状态断点续跑与独立上下文增量复核环

1. **无状态续跑**：不创建 `.status.json`；直接运行 `node "$SCRIPTS_DIR/skill-requirements.mjs" plan campaigns/<slug> <Light|A|B|C> [competition|physical|new-product|poster|retention|live|overseas]` 扫描磁盘已有产物，定位首个可执行的 `ready` 步骤续跑。
2. **禁止同会话「自己审自己」（Step 20 硬纪律）**：宿主支持子代理时，必须派发 **fresh-context 独立子代理**执行 `mc-review`（仅传入 `campaigns/<slug>/` 路径、适用市场与 `brief.md`，剥离生成阶段的心理锚定）；不支持子代理时须在 `review.md` 顶部标注 `⚠️ 同会话自检模式，上线前须人工独立复核`。
3. **定向回炉与 3 轮熔断**：根据 `review.md` 末尾 `### 评审结论`（由 `skill-requirements.mjs` 解析），若存在 `severity: block` 则仅定向修订被阻断文件的归属技能（不从零重写、不级联重跑下游）；第 2 轮起严格走 `mc-review` 增量复核协议，满 3 轮仍未过则停止自动回炉交人工拍板。

## 策略与渠道交付说明

`strategy.md` 五栏分别写清实际内容；`channel.md` 覆盖主阵地、辅助阵地、达人、投放、约束和监测（不适用项说明原因）。仅在战役已建立 `research/evidence.json` 时校验 `[E编号]` 引用与用途匹配提醒；轻量/单步战役不强制先建研究台账。

## 免费工具获客（`channel.md`，`--mode free-tool`）

仅做此专项时直接交付渠道试点。另起六行，每行用字段名加全角冒号和具体内容：

- 用户任务：挑选购买前反复出现的计算或诊断任务，写出必要输入、计算方法及不适用范围。
- 免费结果：先给完整的实用结果和下一步，不用邮箱解锁。
- 自愿留资：结果后按需提供咨询，允许跳过，明确联系用途及退出方式。
- 合格线索：事先定义服务范围、意向和去重规则，交 `mc-analytics` 核对完成与预约事件。
- 成本上限：从可承受获客成本和历史线索成交率反推，缺数据只给假设区间。
- 停止条件：写明观察期和复核节点。无合格线索或单位成本超限停止当前试点。

用 `node "$SCRIPTS_DIR/skill-requirements.mjs" free-tool pilot.json` 复核（费用和单条上限均为分；窗口未成熟或成本不全为 `pending`，达标仅送人工复核）。


## 高风险决策复核

给出投放、定价、首批采购、流量预测或市场进入建议时，同句引用用途匹配的 A/B 证据，分行写「替代方案：」「关键反证：」「止损条件：」。投放另列「增量订单：」「单笔贡献分：」「新增成本分：」，每行填一个整数，后两项以分计。复核 `queries.json` 的目标与 `claims[].scope` 是否一致，按 `proofs` 回查原文。投放必须用同一方案的 `orders`、`margin-fen`、`cost-fen` 实测行对账。仅有挂牌、摘要、跨市场推断或研究未完成时，列出缺口和最低成本验证。若 `--finish` 返回 `decision.ok=false`，向用户列出复核意见并明确暂缓采用。执行前仍需人工核验。
