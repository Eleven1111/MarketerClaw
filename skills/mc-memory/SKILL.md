---
name: mc-memory
description: 品牌记忆读写与预算维护
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。保留原始证据等级与日期，未验证假设不得写成事实。

## 确定性操作命令与四态无损追溯规则

单品牌默认读写工作区 `memory/brand-memory.md`，多品牌传 `--brand <slug>`（或由 `brief.md` 的 `brand:` 解析），**严禁人工数行或物理删除历史记录**：
- **初始化与读取**：`node "$SCRIPTS_DIR/memory-ops.mjs" init [--workspace <dir>] [--brand <slug>]`（安全从 seed 创建，绝不覆盖已有记忆）；`memory-ops.mjs read --layer <resident|archive>` 按需分层读取。
- **结构变更预览与校验**：旧版迁移、观点迭代取代、待验证洞察证实/证伪、超预算归档统一优先使用 `node "$SCRIPTS_DIR/memory-ops.mjs" <migrate|supersede|resolve|archive> <path> [参数]` 生成无损预览，落盘后必跑 `memory-ops.mjs check <path>` 校验章节顺序、分隔标记与常驻层 `≤100` 行预算。

## 常驻层 100 行超预算无损压缩顺序（档案层永不压缩删改）

当 `memory-ops.mjs check` 报告 `overBudget: true` 时，严格按以下优先级压缩常驻层：
1. 先运行 `memory-ops.mjs archive <path> --date <YYYY-MM-DD>`，将常驻层所有标有 `📌 状态：已过期` 或 `⚠️ 已被…取代` 的条目**整条原样迁入档案层 `## 历史洞察（含已过期）`**（确认写入档案层后再从常驻层移除）。
2. 若仍超 100 行，将同一主题的多条已验证洞察合并为一条精炼结论，同时把原始明细条目完整移入 `## 历史洞察（含已过期）`，并将已固化进 `## 品牌定位` 的早期洞察归档，重跑 `check` 直至 `ok: true`。
