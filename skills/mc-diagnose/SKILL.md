---
name: mc-diagnose
description: 营销全链路诊断
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。用竞争解释反查根因。

## 实测信号先行与四模式精准分流（拒绝单点问题灌水八维长文）

1. **有 URL / CSV / 历史记录时必先实测**：站点流量或转化异常先跑 `node "$SCRIPTS_DIR/check-site-signals.mjs" <URL>`；日粒度指标突降先跑 `node "$SCRIPTS_DIR/analyze-csv.mjs" anomaly <metrics.csv> --date <列> --metric <列>`；同时读取已有 `analytics.md`、`report.md` 及 `memory/brand-memory.md` 档案层 `## 诊断记录` 排查复发病灶。
2. **按症状选模式并按需加载参考**：
   - 🎯 **专项深挖**（指明具体环节如跳出高、发券不核销）：加载 `references/eight-dim-checklist.md`，直击核心 1–2 维 + 紧邻关联维快扫（含搜转剪刀差、AI 零点击分流与激励失效四因排查表）。
   - 🔍 **全面审计** / 🚑 **断崖急救**（跌超 50% 先查埋点/5xx/封号止血）：加载 `references/eight-dim-checklist.md` 跑完整八维扫描与现金流/封号急救协议。
   - 🚨 **PR 危机与「要不要发声明」研判**：**必先调用** `node "$SCRIPTS_DIR/domain-decisions.mjs" crisis <facts.json>`（`--schema` 查枚举，事实未归因绝不当作无责免死金牌）锁定 `tier`（1–3）与 `quadrant`（1–4），同步加载 `references/crisis-triage-matrix.md` 落地外松内紧止血（Tier 1 静默留档防逆火扩音 / Tier 2 私信闭环不公开争辩 / Tier 3 按四象限执行同理心跳通报、「先合情再合理」或「一线免 KPI 扣罚快速赔付 + 锁界致歉」；严禁有偿删帖、水军控评或向普通消费者发空头律师函）。

## 三步诊断闭环与档案记忆写回（`--mode audit`）

1. **症状→可检测信号拆解** → 2. **置信度根因排序 + 因果链反向验证**（复杂多维根因必做「假设根因消除后症状是否必然消失」反向推演，剔除伪因果）→ 3. **ICE 降序修复路由**（每项动作绑定具体 `mc-*` 执行技能；对外危机声明必交 `mc-review` 过 7 项否决检视）。
4. **记忆写回**：完成后仅向 `memory/brand-memory.md` 档案层 `## 诊断记录` 与 `## Campaign 历史` 追加记录（用 `memory-ops.mjs check --writer mc-diagnose --before <原文件>` 校验，严禁写入常驻层）。
