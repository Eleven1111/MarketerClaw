# 可选工具探测与优雅降级协议（Graceful Detection Protocol）

> MarketerClaw 公开仓 **100% 零外部依赖**，仅凭内置 `scripts/*.mjs`（Node.js 22+ 标准库）即可完整运行。本协议定义当宿主工作站额外装有开源 CLI 或配套技能时，如何按需探测并无痛升级为真数据/真排版模式，同时在空白环境自动优雅降级。

---

## 一、统一探测命令

在需要社媒声量、蓝海打分、网页正文提取、广告库采样、公众号排版或视觉/元数据核验时，先跑一次零依赖探测：

```bash
# 按当前技能探测（推荐，只返回本技能相关的能力域）
node "$SCRIPTS_DIR/detect-tools.mjs" --skill mc-research

# 全量探测或机器可读 JSON
node "$SCRIPTS_DIR/detect-tools.mjs" --json
```

- 返回 `Mode: enhanced` → 对应能力域存在已安装工具，优先调用获取真数据并标注 **`[实测·{工具/来源}]`**。
- 返回 `Mode: standalone`（或无 `node`）→ **正常状态（退出码恒为 `0`）**，立即执行内置降级路径并显式标注 **`[推断]`**，严禁中断或要求用户先装软件。
- 路径默认将 `$HOME` 缩写为 `~`，防止本机用户名泄漏进 `campaigns/` 产物；可通过 `MC_SKILL_ROOTS` 环境变量追加自定义技能目录。

---

## 二、6 大可选能力域与降级矩阵

| 能力域 ID | 探测信号（CLI / Skill） | 适用技能 | 命中时升级动作（`[实测]`） | 未命中降级路径（`[推断]`） |
|---|---|---|---|---|
| `social_search` | CLI: `agent-reach`, `xreach`, `yt-dlp`, `mcporter`<br>Skill: `agent-reach` | `mc-research`, `mc-insight`, `mc-monitor`, `mc-selection`, `mc-kol`, `mc-content`, `mc-geo` | 检索小红书/抖音/B站/微信/X/Reddit/YouTube 真实帖文、评论痛点与视频字幕 | 退回通用 `WebSearch` 或用户提供素材，全表标 `[推断]` |
| `web_extract` | CLI: `defuddle`<br>Skill: `defuddle` | `mc-research`, `mc-insight`, `mc-monitor`, `mc-selection`, `mc-copy`, `mc-seo`, `mc-geo`, `mc-dtc`, `mc-diagnose` | 提取竞品官网、产品详情页、文档的干净 Markdown 正文，减少噪声与 Token | 退回内置 `check-site-signals.mjs` 或宿主基础网页读取 |
| `browser_readonly` | CLI: `ego-browser`, `playwright`<br>Skill: `ego-browser`, `chrome-devtools` | `mc-monitor`, `mc-kol`, `mc-poster`, `mc-seo`, `mc-dtc`, `mc-diagnose` | 只读采样广告透明库（Meta Ad Library / TikTok Creative Center）、SPA 渲染/CWV 或 `poster.html` 视觉预览 | 退回 `check-site-signals.mjs` + 公开检索 + 用户导出 CSV/截图 |
| `niche_scoring` | Skill: `ghost-niche`<br>Env: `GHOST_NICHE_DIR` | `mc-selection`, `mc-research`, `mc-content` | 跑零 LLM Token 的确定性单话题 `scan` 拿真实供需缺口与蓝海分 | 退回内置 7 维选品矩阵 + `calc-marketing.mjs unit-econ` |
| `editorial_cn` | Skill: `wechat-layout`, `tuiqiao`, `chinese-nonfiction-style` | `mc-copy`, `mc-content`, `mc-review` | 中文深度长文/公众号联动去 AI 味规范、独立上下文审读（`tuiqiao`）与公众号内联 HTML 排版（`wechat-layout`） | 用 `mc-copy` 内置克制白话规范 + `check-deliverable.mjs` 输出干净 Markdown |
| `media_assets` | CLI: `gemini-api`, `exiftool`<br>Skill: `shortdrama-producer`, `gemini-api-cli`, `image-generator` | `mc-poster`, `mc-aigc`, `mc-review` | 按需直出海报样图、Seedance/Gemini Omni 多镜分镜或核验图片 EXIF/C2PA 隐式标识 | 输出 2026 模型 Prompt 矩阵、单文件 `poster.html` 与人工元数据核对清单 |

---

## 三、四条安全与配额硬边界（不可越权）

1. **严格只读，零自动社媒写操作**：`social_search` 与 `browser_readonly` 仅用于只读采集、竞品观察与页面核验——**严禁自动点赞、关注、评论、私信、发帖、投放下单或绕过 CAPTCHA / 登录墙**。
2. **配额与费用命令必须前置确认**：确定性免费单次查询可直接执行；凡触发付费 API 批量调用或全量重扫（如 `ghost-niche` 的 `deep` / `monitor --all`、批量生图出片），**必须先说明范围与成本并获用户明确同意**。
3. **视觉生成先样张后扩量**：调用生图/视频工具时，默认只产 **1 组最小样张** 经用户确认风格与文案后再批量生成矩阵。
4. **证据诚实原则**：未实际运行外部工具时，严禁在产出中伪造 `[实测]` 标签或假装调用过工具；工具调用失败/被站点拦截时如实降级为 `[推断]`。
