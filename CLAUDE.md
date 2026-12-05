# MarketerClaw

1. **脚本与技能目录定位（支持仓库内或跨目录全局安装）**：按 `./scripts` → `${MC_HOME:-}` → `~/.claude/scripts` → `~/.codex/scripts` → `~/.gemini/scripts` → `~/.openclaw/scripts` → `~/.hermes/scripts` 查找 `skill-contract.mjs`（对应技能位于同级 `skills/mc-*/`）。所有命令默认在用户的**营销项目工作区**运行，或显式传 `--workspace <项目工作区>`。
2. **路由与风险分诊**：处理营销请求时，先运行 `node "$SCRIPTS_DIR/skill-contract.mjs" --dispatch "<请求>"` 取得入口与目标技能并打开对应 `SKILL.md`。用户以 `/mc-xxx` 指定或命中唯一专项技能时直通执行（单步需求**先交付、后提醒**）；未命中唯一触发词或涉及多技能时打开 `skills/mc-cmo/SKILL.md` 完成风险分诊与路由（仅对高危烧钱扩量、逆火公关声明、冷流量暗黑模式激励、全局定位大改 4 类动作前置拦截一次，向普通消费者发空头律师函拒绝执行）。
3. **无状态落盘与成稿门禁**：通过 `--context <skill>` 解析 `campaigns/<slug>/<file>` 与上游文件（不维护 `.status.json`），原生直写落盘（严禁残留 `{当前年份}` 等未替换占位符），完成后运行 `--finish <skill> campaigns/<slug>/<file> [--mode <mode>]` 过合规与结构门禁，阻断项当场修复至通过后再向用户输出交付摘要。
