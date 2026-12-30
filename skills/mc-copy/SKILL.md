---
name: mc-copy
description: 高转化文案写作
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 写作和审读

用 `node "$SCRIPTS_DIR/detect-tools.mjs" --capability editorial_cn` 定位 writing-core。若已安装，从其目录读取 `compiled/rules_commercial-copy.md` 与 `references/precision-protocol.md`。独立运行时按以下原则审读。结合本次任务和已有的 `brand.md`、`insight.md`、`content/{平台}.md` 了解受众、承诺与条件，资料不足时说明假设。

用户指定参考写法时可查 `references/copy-masters-styles.md`。场景、对比、证言、分行、抒情或直接说明按需选用。长短句、开场和收尾由品牌、读者和材料决定。范例不要求模仿个人。

实测数据、用户证言和比较要有依据。缺失的信息先核实或收窄承诺，公开正文不带待补标记。如实交代影响购买的限制、缺陷与适用条件，不虚构取舍，不限制法定退货和三包权利。

按任务交付版本。需要多版时用 `--mode variants`，默认主稿与两份备选，Tagline 为一主五备，Hook 为一主三备。各版可以从不同角度展开。内部交付卡由 `--finish` 单独返回。

每版先按 B2 从标题到结尾通读全文，检查读者是否能把承诺、依据、适用范围和行动联系起来。再核对来源与局部疑问，改后重读全文。已安装 writing-core 时在其目录用 `python3 -I scripts/lint_draft.py <稿件绝对路径> --profile commercial-copy` 复检。风格提示供参考，保留原有交付校验。

落地页改写先读同战役 `dtc.md` 的优先项。沿用入口承诺和适用条件，只改指定模块，交付原句、改句与待验证假设。若只要求写稿，仍直接交付，不强制做整页审计。
