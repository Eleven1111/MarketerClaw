# MarketerClaw

**EN** · A 25-skill marketing operations pack for OpenClaw, Claude Code, Gemini / Antigravity, and Codex. Describe your campaign in plain language — the system routes, produces ready-to-distribute deliverables, and verifies math, web signals, and compliance with zero-dependency Node scripts. No forms, no lockfiles, no extra model config required.

**中文** · 面向 OpenClaw、Claude Code、Gemini / Antigravity 与 Codex 的 25 技能营销作战包。用自然语言描述营销任务，系统直接产出可分发文档，并通过零外部依赖的确定性 Node 脚本完成统计检验、SEO/GEO 探测与合规门禁。无表单、无 `.status.json` 锁文件、零额外模型配置。

支持国内市场、海外市场和跨境双线作战。

---

## 安装 · Install

```bash
# 默认安装到 OpenClaw workspace
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash
```

指定目标或宿主 / Install to specific target or host:

```bash
# 指定 OpenClaw workspace
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash -s /path/to/your/workspace

# 安装到当前目录（含本地 seed 记忆初始化）
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash -s -- --local

# 安装到 Claude Code / Gemini (Antigravity) / Codex
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash -s -- --claude
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash -s -- --gemini
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash -s -- --codex
```

## 升级 · Upgrade

```bash
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash
```

> ⚠️ 升级会覆盖所有 `skills/mc-*` 文件。如果你修改过技能内容，请先备份。
> `campaigns/`（产出目录）和本地 `memory/brand-memory.md`、`memory/default/profile.md` 不会被覆盖。

---

## 技能一览 · 25 Skills

所有单步营销请求默认**先交付、后建议**；仅在触发高风险红线（烧钱预算越权、公关反噬/法律红线、冷流量暗黑模式激励、全局定位大改）时前置拦截。

| 技能 | EN | 用途 | 独立可用 |
|------|----|------|---------|
| `mc-cmo` | CMO | 统一入口与战略顾问（单步先交付后建议，仅高风险前置拦截，自动路由 25 技能） | ✅ |
| `mc-orchestrate` | Orchestrate | 战役策划与全链路编排（轻量单战役 + A/B/C 三档自主编排，无状态文件续跑 + 独立上下文 `mc-review` 增量复核） | ✅ |
| `mc-brand` | Brand | 品牌策略与叙事体系（定位、人格过载防线、语调视觉、多品牌架构与故事系统，整合原 `mc-storyteller`） | ✅ |
| `mc-insight` | Insight | 文化洞察（时代情绪、圈层语言、地域差异、文化时机、表达领土与反面红线） | ✅ |
| `mc-research` | Research | 市场调研（行业趋势、品类机会、痛点挖掘、人群洞察、搜索热度与社媒声量） | ✅ |
| `mc-monitor` | Monitor | 竞品情报、货盘销量与舆情危机监控（Mode A1 格局反打整合原 `mc-compete` / Mode A2 货盘价格 / Mode B 舆情 10 项升格信号） | ✅ |
| `mc-selection` | Selection | 选品决策（7 维量化评分、利润与回本 ROAS 测算、平台适配、供应链与合规排雷） | ✅ |
| `mc-product` | Product | 造品策略（需求空白、差异化与反内卷价值工程、体验路径、命名包装与域名初筛、产品线架构） | ✅ |
| `mc-content` | Content | 单平台内容生产（国内 6 + 海外 10 平台 2026 现行规格、脚本与发布包） | ✅ |
| `mc-copy` | Copy | 文案写作（23 位顶级写手风格基因 + 9 种风格原子，覆盖 Tagline/社交/电商/广告/软文/品牌宣言） | ✅ |
| `mc-poster` | Poster | 商业海报设计与可预览输出（支持 `poster.md` 规格书与 `poster.html` 单文件预览 + WCAG 2.1 对比度校验） | ✅ |
| `mc-aigc` | AIGC | AI 视觉与音画视频内容生成（MJ V7/Flux/GPT-Image/Nano Banana/Seedream/Seedance 2.x/Veo 3/Gemini Omni/Runway Gen-4） | ✅ |
| `mc-kol` | KOL | 达人营销（小红书买手/KOS/乘风、微信推客、TikTok GMV Max、达人分层筛选、Brief 与受访防切片） | ✅ |
| `mc-livestream` | Livestream | 直播运营（人货场、千川全域/阿里全站/微信小店/GMV Max、脚本节奏、执行 SOP、GPM 测算与切片分发） | ✅ |
| `mc-seo` | SEO | 搜索引擎优化（CWV LCP/INP/CLS、技术 SEO、结构化 Schema、Amazon COSMO/Rufus、百度与多语言出海） | ✅ |
| `mc-geo` | GEO | AI 搜索可见性优化（Google AI Mode、ChatGPT Search/ACP、Perplexity、腾讯元宝/DeepSeek/豆包/夸克 + 10-Bot 爬虫与 `/llms.txt` 探测） | ✅ |
| `mc-community` | Community | 私域与社群运营（企微/微信小店/送礼物/Discord/WhatsApp、会员分层与合规激励） | ✅ |
| `mc-automation` | Automation | 营销自动化（生命周期触发流、Lead Scoring、邮件送达率 SPF/DKIM/DMARC/RFC 8058 与真实转化口径） | ✅ |
| `mc-retain` | Retain | 客户留存与客单价提升（真实 RFM 量化分群、需求窗口驱动触达、LTV 与 AOV 组合拳） | ✅ |
| `mc-dtc` | DTC | 海外独立站全栈蓝图（Shopify Checkout Extensibility/Web Pixels、Consent Mode v2、Meta ASC/TikTok GMV Max、2026 关税与 EU GPSR） | ✅ |
| `mc-analytics` | Analytics | 数据分析、健康度看板与异常预警（漏斗、归因、A/B 显著性与 SRM 检验、三层看板与异常规则，整合原 `mc-dashboard`） | ✅ |
| `mc-diagnose` | Diagnose | 营销全链路诊断（支持单症状深度追根或八维框架全盘扫描，含 AI 零点击流量影响） | ✅ |
| `mc-report` | Report | Campaign 复盘与轻量周报（MER/增量归因拆解、经验回写品牌记忆） | ✅ |
| `mc-review` | Review | 品牌调性 + 多法域合规双审（广告法/FTC/ASA/GDPR+EU GPSR/景品表示法，支持第 2 轮起增量复核协议） | ✅ |
| `mc-memory` | Memory | 品牌记忆管理（分层常驻/归档读写、预算巡检与多品牌隔离） | ✅ |

每个技能都可独立调用，也可通过 `mc-orchestrate` 按需串联（轻量单战役或 A/B/C 三档全链路）。

---

## 零依赖确定性工具 · Zero-Dependency CLI Scripts

所有脚本位于 `scripts/`，仅使用 Node.js 22+ 原生模块，无需 `npm install`：

| 脚本 | 用途 |
|------|------|
| `scripts/check-deliverable.mjs` | 落盘后统一质量门禁（反占位符、反黑帽/暗黑模式、AI 腔、引用完整性、必填字段与海报 WCAG 对比度） |
| `scripts/compliance-scanner.mjs` | 统一合规与暗黑模式扫描引擎（单一真相源，含否定语境/跨分句/跨行防绕过） |
| `scripts/memory-ops.mjs` | `brand-memory.md` 初始化（从 `.seed.md`）、分层行数统计与常驻层 `≤100` 行校验 |
| `scripts/calc-marketing.mjs` | 确定性营销计算：`ab-test`（双尾 Z 检验 + 95% CI + SRM $\chi^2$）、`mde`、`unit-econ`（保本 ROAS）、`gpm` |
| `scripts/analyze-csv.mjs` | 真实订单/指标 CSV 分析：`rfm`（真实分位数 RFM 分层与 GMV 占比）、`anomaly`（28 天 $\pm 2\sigma$ 与 56 天 P5/P95 异常检测） |
| `scripts/check-brand-handles.mjs` | 域名可用性初筛（DNS + RDAP `domain`）与海报/品牌配色 WCAG 2.1 对比度计算（`contrast`） |
| `scripts/check-site-signals.mjs` | 实站抓取与探测：robots.txt（10 个 AI 爬虫策略矩阵）、`/llms.txt`、sitemap、页面 on-page 元信息与 JSON-LD 提取 |
| `scripts/check-schema.mjs` | JSON-LD 结构化数据必填字段校验 + 2026 已退役 SERP 特性提醒（`WebSite`/`FAQPage`/`HowTo`） |
| `scripts/check-compliance-refs.mjs` | 法规参考表与易过期 2026 平台规格表（`last_verified:`）结构与 180 天新鲜度校验 |
| `scripts/detect-tools.mjs` | 可选本机工具优雅探测（Graceful Detection）：零依赖检测 `agent-reach` / `defuddle` / `ego-browser` / `ghost-niche` / `wechat-layout` 等可选工具，命中升格 `[实测]`，未命中无缝降级（详见 `skills/mc-cmo/references/tool-adapters.md`） |

---

## WebUI

A clean stateless dashboard that scans `campaigns/{slug}/*.md` and `*.html` directly (no `.status.json` lock file).

```bash
cd webui
npm install
npm run dev   # http://127.0.0.1:3000 (local only — campaign files contain budgets and strategy)
```

Campaigns are read from `$MC_WORKSPACE/campaigns` when `MC_WORKSPACE` is set, otherwise from the repo root's `campaigns/`.

**Features:**
- Stateless campaign discovery and workflow progress directly from deliverables on disk
- Pipeline visualization across all 25 skills
- Markdown / HTML deliverable viewer
- SSE-based live directory watch (no manual refresh)

---

## 产出结构 · Output Structure

```
campaigns/skincare-dtc-us-launch/
├── brief.md
├── research.md
├── brand.md
├── strategy.md
├── geo.md
├── seo.md
├── automation.md
├── dtc.md
├── analytics.md
├── poster.md / poster.html
├── content/
│   ├── TikTok.md
│   ├── Instagram.md
│   └── YouTube.md
├── channel.md
├── monitor.md
├── review.md
└── report.md
```

每个文件独立落盘，可直接发给对应团队成员；`brand.md` 为全局品牌上下文。

---

## 目录结构 · Directory Tree

```
MarketerClaw/
├── skills/                # 25 个核心营销技能（每个 SKILL.md ≤ 350 行 + 按需加载 references/）
├── scripts/               # 零依赖 Node 确定性计算、探测、记忆与合规门禁脚本
├── templates/disciplines/ # 跨技能统一纪律模板（由 scripts/sync-disciplines.mjs 同步）
├── memory/                # 干净的 .seed.md 模板（个人记忆文件 .gitignore 不入库）
├── webui/                 # Next.js 本地无状态 campaign 看板
├── tests/                 # Node 原生测试套件（node --test）
└── install.sh             # 多宿主安装器（OpenClaw / Claude Code / Gemini / Codex）
```

---

## 工作流程 · Workflow

```
文化洞察 (mc-insight) ──▶ 市场调研 (mc-research) ──▶ 竞品与舆情 (mc-monitor)
        ↓                        ↓
品牌策略与叙事 (mc-brand) ◀── 选品 (mc-selection) ──▶ 造品 (mc-product)
                                 ↓
用户输入 ──▶ mc-cmo（先交付后建议 / 高风险拦截）──▶ 战役与编排 (mc-orchestrate)
                                 │
          ┌──────────────────────┼──────────────────────┐
          ▼                      ▼                      ▼
     内容与创意               搜索与增长              渠道与私域
content / copy / poster     seo / geo / dtc      kol / livestream / community
        aigc                 analytics / retain        automation
          └──────────────────────┼──────────────────────┘
                                 ▼
              独立上下文双审 (mc-review) ──▶ 复盘与记忆回写 (mc-report / mc-memory)
```

---

## 平台与法域覆盖 · Platform & Compliance Coverage

- **国内 / Domestic**：小红书 · 抖音 · 微信（公众号/服务号/微信小店/视频号/企微）· 微博 · B站 · 淘宝/天猫 · 百度 · 腾讯元宝 / DeepSeek / 豆包 / 夸克
- **海外 / Overseas**：Instagram · TikTok · YouTube · Facebook · X · Pinterest · LinkedIn · Amazon · Google Ads & AI Mode · ChatGPT / Perplexity · Email
- **合规法域 / Jurisdictions**：中国广告法与平台规则 · 美国 FTC · 英国 ASA/CAP · 欧盟 GDPR & **EU GPSR (2023/988)** · 日本景品表示法 · 韩国表示广告法 · 东南亚各国

---

## 设计原则 · Design Principles

1. **先交付、后建议 / Deliver first, nudge after** — 单步需求不层层盘问，高风险决策才前置拦截
2. **文件即状态 / Files are state** — 彻底移除 `.status.json` 锁文件与临时管道，落盘即真相
3. **代码算数字，模型做策略 / Deterministic code for math, LLMs for strategy** — 统计检验、RFM、对比度、爬虫与合规模板由确定性脚本跑
4. **轻量入口 + 按需深读 / Slim SKILL.md + on-demand references** — 全部 25 个 `SKILL.md` 控制在 350 行以内，参考表按需读取
5. **全球市场原生 / Global-native** — 国内 + 海外 + 多法域，一套技能包覆盖

---

## 许可 · License

源码可见，但不是开源软件（source-available）。个人非商业用途可免费安装、使用和修改；商业使用（为付费客户产出交付物、并入收费产品或服务、部署到商业 SaaS）和再分发都需要版权方的书面许可。完整条款见 [LICENSE](LICENSE)。

Source-available, not open source. Free for personal, non-commercial use; commercial use and redistribution require written permission. See [LICENSE](LICENSE).
