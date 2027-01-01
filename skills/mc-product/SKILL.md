---
name: mc-product
description: 定义新品功能、首发定价、套餐实验、命名或包装。多个现成商品择一试卖用 mc-selection。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 确定性工具与按需参考模块

- **命名域名初筛**：产英文/拼音命名方案时必跑 `node "$SCRIPTS_DIR/check-brand-handles.mjs" domain <name1.com> <name2.com>`（注明 DNS/RDAP 仅作域名初筛，正式商标须检索 CNIPA / USPTO / EUIPO）。
- **跨 SKU 单元经济与打样潜力**：用 `node "$SCRIPTS_DIR/calc-marketing.mjs" unit-econ` 核算 BOM、履约、包材辅料与平台佣金后的真实贡献毛利与保本 ROAS；实体非标品打样前可用 `domain-decisions.mjs sample-potential` 验抗比价潜力。
- **按需加载参考**：① 加载 `references/product-naming-packaging.md`（品类量化立规、3 分钟微胜利与三态自传播、命名反面清单、木马钩子×利润池架构、包装 Brief）；② 实体消费品/家居/配饰/白牌升级同步加载 `references/physical-craft-premium.md`（形·色·纹·图四维无重模轻改造、公有领域高价符号转译、开箱工程与降退货设计；SaaS/服务类跳过）。

## 营销反哺造品 5 步框架（`--mode brief` / `naming`）

1. **需求空白识别**：结合 `insight.md`、`research.md`、`selection.md`，从功能、情绪、身份认同与高频微场景四个切面锁定尚未被满足的最大空白。
2. **差异化路径与品类量化立规**：选定主攻差异化维度，将「质感好、耐用、温和」等模糊形容词改写为**第三方可检测公差或物理标准**（严禁虚标参数或量产暗降减配）。
3. **Product Brief 与原型实证时刻（Proof Moments）**：写清一句话价值主张、关键规格与安规认证（含出海 EU GPSR 等）、将 `brand.md` 人格承诺落为 3–5 个可感知产品/服务制度支点，以及**明确「不做什么（反定义）」**防研发功能蔓延。
4. **首用 3 分钟微胜利与三态自传播**：设计开箱即懂的「3 分钟微胜利 + 嵌入旧习惯槽位 + 物理触发器」降低闲置退货，兼顾未拆箱、使用中、晒单时三态视觉辨识度；输出过反面清单并完成域名初筛的 3–5 个命名与包装 Brief。
5. **木马钩子品 × 后手利润池架构**：明确产品线延伸路径与品牌署名层级（对齐 `mc-brand`），算清引流钩子 SKU 与高毛利复购/配件池的整体回本红线。

## 定价与套餐实验（`--mode pricing`）

首次报价、试价或降价前，读 [首次定价与降价测算](references/price-setting.md)。

成稿按「套餐、随机单位、每人净贡献、护栏、停表条件」分别独占一行，使用「字段名：具体内容」。列明对照和候选套餐的价格、权益、计费周期与取舍；每人净贡献 =（折后退款前实收合计 − 退款合计 − 全组可变成本）÷ 原分配人数 `n`（含未购买者）。用 `node "$SCRIPTS_DIR/pricing-experiment.mjs" experiment.json` 复核（金额均为同币种的分）。


## 高风险决策复核

给出投放、定价、首批采购、流量预测或市场进入建议时，同句引用用途匹配的 A/B 证据，分行写「替代方案：」「关键反证：」「止损条件：」。投放另列「增量订单：」「单笔贡献分：」「新增成本分：」，每行填一个整数，后两项以分计。复核 `queries.json` 的目标与 `claims[].scope` 是否一致，按 `proofs` 回查原文。投放必须用同一方案的 `orders`、`margin-fen`、`cost-fen` 实测行对账。仅有挂牌、摘要、跨市场推断或研究未完成时，列出缺口和最低成本验证。若 `--finish` 返回 `decision.ok=false`，向用户列出复核意见并明确暂缓采用。执行前仍需人工核验。
