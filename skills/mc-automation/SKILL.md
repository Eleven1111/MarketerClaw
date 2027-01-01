---
name: mc-automation
description: 设计欢迎、弃购、购后等自动触达序列，明确触发、退出、频控和授权条件。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 确定性静默门禁与按需参考

1. **单次触达必过确定性门禁**：调用 `node "$SCRIPTS_DIR/domain-decisions.mjs" contact <facts.json>`（先跑 `--schema` 查看字段；13 个必填。境外触达须同时填 `market`、`medium`，回应客户来信填 `initiatedByCustomer`；返回 `warning` 表示同意依据未核对，不可当作可发），按「退订与明示同意校验 → 跨渠道同目标已转化互斥 → 未闭环客诉/退换强制挂起 → 大单 7–14 天饱和期静默 → 冷线索禁推逼单/打卡/裂变 → 体验峰值才发邀评转介绍 → 预计消耗周期 75%–120% 补货窗（超期转召回复核） → 22:00–08:00 静默时段与日/周频控」顺序判定放行、延后或静默。
2. **按需加载参考**：动笔前读取 `references/automation-workflows.md`（七大标准工作流分支骨架、Lead Scoring 校准与 2026 邮件/短信送达合规）；涉及激励杠杆时同步对齐 `../mc-retain/references/behavior-stage-incentives.md`。

## 工具无关可配置 5 要素规范（`--mode workflow`）

每条输出工作流必须写清**「触发条件 + 退出条件 + 需求窗静默抑制规则 + 频控互斥 + 分支动作与所需素材清单」**，使团队可直接配置到 Klaviyo / HubSpot / Braze / 企微 / CDP：
1. **生命周期对齐**：明确匿名访客 → 线索 → 激活 (MQL/PQL) → 首购 → 活跃 → 沉默 → 流失的进入/退出阈值（电商默认 30d 沉默 / 90d 流失，SaaS 默认 14d / 60d）。
2. **反僵化分支设计**：覆盖 Welcome、弃购挽回（最多 3 次且严禁虚构低库存）、购后跟进（送达+1d 推 3 分钟首用微胜利，峰值体验才邀评）、无羞耻 Win-Back（附 1 题流失归因回流产品诊断）及 SaaS 的 PLG/PQL 激活流（严禁隐藏自动升档扣费）。
3. **告别失真打开率与严守送达合规**：因 Apple MPP 预加载污染，**严禁以 Email 打开率作为核心 KPI 或 Lead Scoring 加分项**，统一改盯真实 CTR、回复率、归因下单率与投诉率（压在 `0.1%` 以下）；批量邮件必配齐 SPF + DKIM + DMARC 与 RFC 8058 一键退订，国内商业短信/外呼必须具备明示同意与退订通道。
