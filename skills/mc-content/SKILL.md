---
name: mc-content
description: 单平台内容生产
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 平台规格检索与多平台落盘规则

- **分工与落盘**：`mc-content` 负责平台原生选题矩阵、开头钩子与内容结构（需进一步打磨品牌文案时交下游 `mc-copy`）；通过 `--context mc-content --platform <平台名>` 按平台分语种独立写入 `campaigns/<slug>/content/<平台>.md`（国内中文，海外默认目标市场语言）。
- **2026 平台规格查询**：动笔前运行 `node "$SCRIPTS_DIR/check-compliance-refs.mjs" --show mc-content/platform-specs-2026` 读取小红书（乘风）、抖音（千川全域）、微信生态（视频号挂车/送礼物 + 公众号同步腾讯元宝 GEO 信源）、TikTok（Spark Ads + GMV Max）、IG/YT/X 等现行规格，严禁沿用已退役特性。
- **灵活产出结构**：单篇直出完整成稿+标题备选+封面与 CTA；矩阵模式（`--mode matrix`）输出 **2–5 个差异化切角**（每角必含成品标题、形态、首句/前 3 秒钩子、核心论据与 CTA），守住 `brand.md` 原型视觉编码，不为追短期烂梗破坏主页一致性。

## 中文长文与技术说明

按读者和材料选择切入点、叙事视角和篇幅。客观比较不同路线，交代品牌的利益关系、适用条件与取舍。商业合作显著标明广告。不要用无依据的优越性断言或贬低同行。

读者不熟悉参数时可用有依据的生活参照或简短解释。保留单位、测试方法和条件。续航按实际场景和实测时长说明，不能用电池容量直接换算使用天数。

中文稿可用 `node "$SCRIPTS_DIR/detect-tools.mjs" --capability editorial_cn` 定位 writing-core。已安装时读取相应文体卡与 `references/precision-protocol.md`，按文体检查成稿。独立运行也须先通读全文，追踪读者的理解与感受，再核对事实、因果、语气和限定条件，改后重读全文。检查器的风格提示不作交稿门槛。
