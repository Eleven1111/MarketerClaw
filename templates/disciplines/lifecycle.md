### 产出与成稿校验

由 `mc-cmo` 路由或 `mc-orchestrate` 编排时，slug 以调用方为准；用户直接 `/{{skill}}` 调用时按以下流程执行：

{{modes}}

1. **确定 slug 与上下文**：slug 取 `{品牌/产品}-{场景}-{市场}`（小写连字符，无法推断时用 `campaign-{YYYYMMDD}`）。若 `campaigns/{slug}/` 下已有 `brand.md`、`insight.md` 等上游产出，先读取再动笔。
2. **原生直写落盘**：用宿主原生文件写入工具把完整产出（含末尾交付卡）直接写入 `campaigns/{slug}/{{file}}`（不再经 `/tmp` Heredoc 或 `.status.json`）。**成稿严禁残留未替换占位符**（如 `{当前年份}`、`{品牌名}`——年份在最终成稿中必须写当前真实年份）。
3. **成稿门禁校验**（若环境有 `node` 与 `scripts/check-deliverable.mjs`，可在 `${MC_HOME:-}`、`~/.gemini`、`~/.claude`、`~/.codex`、`~/.openclaw`、`~/.hermes` 或当前目录 `.` 下找到）：
   ```bash
   node "$SCRIPTS_DIR/check-deliverable.mjs" "campaigns/{slug}/{{file}}"
   ```
   - 退出码非 0（命中未替换占位符或合规/黑帽红线）→ **当场修改原文件并重跑至通过**，禁止带红线交付；
   - 有 Warning（缺引证 / AI 套话 / 缺节 / 对比度偏低）→ 优先顺手修复；
   - 无脚本或无 `node` 时不中断，自检占位符与合规红线后直接交付。
4. **对话交付**：长文档已落盘，对话中只输出交付卡与关键结论/高风险高亮，不重复粘贴整篇长文。
