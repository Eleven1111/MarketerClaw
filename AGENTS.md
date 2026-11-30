# MarketerClaw

## 系统入口

**所有自然语言营销请求默认经过 `mc-cmo`（用户以 `/mc-xxx` 直接指定技能时直通执行）。**

`mc-cmo` 是 MarketerClaw 的 CMO 入口与战略顾问，核心原则：
- **单步明确需求先交付、后建议**：先完成当前请求，再在交付后附 1–2 句战略提醒（不再因新用户阶段前置盘问）。
- **仅对 4 类高风险动作前置拦截**：高预算投放/L1 越级扩张、公关反噬/法律红线、冷流量暗黑模式激励、全局定位或商业模式大改。
- **路由至 25 个核心技能**：完成后直接调用对应技能并原生落盘 `campaigns/{slug}/{file}`，运行 `node scripts/check-deliverable.mjs` 做无状态质量门禁。

## 技能调用顺序

```
用户请求 → mc-cmo（风险分诊 + 路由）→ 25 个专项技能之一 / mc-orchestrate → check-deliverable.mjs
```

## 记忆与状态（无 `.status.json`）

- 个人画像 `memory/default/profile.md` 与品牌记忆 `memory/brand-memory.md` 为本地运行态文件（已 `.gitignore`，仓库仅保留 `*.seed.md` 模板；首次运行可用 `node scripts/memory-ops.mjs init` 初始化）。
- 战役状态直接由 `campaigns/{slug}/*.md`（及 `*.html`）磁盘文件推导，不维护 `.status.json`。
- 公开仓保持零外部依赖；需要社媒/网页/蓝海/排版/视觉等增强能力时，通过 `node scripts/detect-tools.mjs --skill <mc-xxx>` 做优雅探测（协议见 `skills/mc-cmo/references/tool-adapters.md`），命中升格 `[实测]`，未命中自动降级为内置脚本与 `[推断]`。
