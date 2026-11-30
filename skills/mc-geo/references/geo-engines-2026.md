# 2026 AI 搜索引擎格局与 Agentic Commerce 参考表

> last_verified: 2026-11-30
> 归属技能：`mc-geo`（每 180 天由 `scripts/check-compliance-refs.mjs --freshness` 巡检保鲜）。

---

## 一、2026 国内外主流 AI 搜索引擎格局

| 引擎 / 产品 | 核心检索与信源机制 | 品牌可见度优化重点 |
|------------|-------------------|-------------------|
| **Google AI Overviews & AI Mode** | 基于 Google 索引与 Gemini 深度检索汇总（原试验代号 SGE 已正式合并上线）[1] | 扎实传统 SEO 基础 + 实体清晰度 + 结构化对比表 + E-E-A-T 第一手实证 |
| **ChatGPT Search & Shopping** | 整合网页索引与 OpenAI 实时搜索爬虫 `OAI-SearchBot` / `ChatGPT-User`（原 SearchGPT 已全面并入 ChatGPT）[2] | 放行 `OAI-SearchBot`；结构化产品参数页 + 权威第三方评测引用 + 接入商品 Feed（见下节 ACP） |
| **Perplexity** | 实时多源网页检索 + 行内引用标注（`PerplexityBot` / `Perplexity-User`）[3] | 放行检索/实时爬虫；发布原创统计与可提取的「声明+证据」事实单元 |
| **Claude Web Search** | 实时网页检索与引证（`Claude-SearchBot`）[4] | 高事实密度、少废话营销腔、清晰定义与对比矩阵 |
| **腾讯元宝（微信生态闭环）** | 深度接入**微信公众号 / 视频号生态独家信源**与全网检索（2025–2026 国内品牌 GEO 头号胜负手）[5] | 系统运营品牌官方公众号与垂类权威号深度评测/白皮书，标题与首段实体清晰、结构化数据详实 |
| **DeepSeek（联网搜索）** | 强推理链 + 偏重权威媒体、技术白皮书、官方公告与高信息密度问答长文 [6] | 避免软广水文；沉淀可验证评测报告、公开检测参数、知乎/官网深度技术解析 |
| **豆包 / 夸克 AI 搜索 / 小红书站内 AI（点点/问一问）** | 依托字节生态（抖音/头条/百科）、阿里夸克索引及小红书社区真实笔记聚合 [7] | 布局对应生态高赞实测笔记、统一品牌实体词、覆盖「对比/避坑/适用人群」自然语言提问 |

---

## 二、AI 爬虫分层策略（与 `scripts/check-site-signals.mjs` 同步）

| 层级 | 代表爬虫 | 建议策略 |
|------|---------|---------|
| **检索层（Search/RAG）** | `OAI-SearchBot`、`PerplexityBot`、`Claude-SearchBot`、`Bytespider` | **必须放行**，误封即从对应 AI 搜索结果中消失 [2][3][4] |
| **实时层（User Live-Fetch）** | `ChatGPT-User`、`Perplexity-User` | **允许无登录访问核心公开页**，避免用户点开引用遭遇登录墙 [2][3] |
| **训练层（Model Training）** | `GPTBot`、`ClaudeBot`、`Google-Extended`、`Applebot-Extended` | 按品牌版权策略自行决定 Allow/Disallow，**屏蔽训练层不影响实时搜索引用** [2][4][8] |
| **`/llms.txt` 导航清单** | 站点根目录 Markdown 摘要文件 | 可选加分项：汇总品牌核心定位、产品目录与权威文档 URL，降低 AI 抓取噪音 [9] |

---

## 三、交易型 AI 导购（Agentic Commerce）接入要点

AI 搜索正从「问答引用」走向「对话内直接下单」，电商与 DTC 品牌须把 GEO 延伸至商品数据源层：

| 平台能力 | 机制与准入条件 | 品牌动作清单 |
|---------|---------------|-------------|
| **ChatGPT Instant Checkout / ACP (Agentic Commerce Protocol)** | OpenAI 与 Stripe 推出的开放代理商贸协议，支持在 ChatGPT 对话内直连 Shopify / 合作商户完成结账 [10] | ① 规范化商品 Feed（准确价格、实时库存、SKU 变体、退换政策）；② 完善 `Product` + `AggregateRating` JSON-LD；③ 评估 Shopify / Stripe ACP 接入 |
| **Perplexity Shopping / Buy with Pro** | 结合商户商品数据与全网真实评测生成对比卡片并支持站内一键购 [11] | 申请接入 Perplexity Merchant Program；优化第三方独立评测与真实用户口碑分布 |

---

## 来源

[1] Google Search Central: AI Features and Your Website — https://developers.google.com/search/docs/appearance/ai-features
[2] OpenAI Platform Docs: Overview of OpenAI Crawlers (OAI-SearchBot / GPTBot / ChatGPT-User) — https://platform.openai.com/docs/bots
[3] Perplexity Docs: Perplexity Crawlers (PerplexityBot / Perplexity-User) — https://docs.perplexity.ai/guides/bots
[4] Anthropic Help Center: Does Anthropic crawl data from the web and how can site owners block the crawler? — https://support.anthropic.com/en/articles/8896518
[5] 腾讯元宝 / 微信搜一搜接入说明（公开产品文档与官方发布） — https://yuanbao.tencent.com/
[6] DeepSeek 官方文档与联网搜索能力说明 — https://www.deepseek.com/
[7] 字节跳动爬虫说明（Bytespider）与生态检索文档 — https://zhanzhang.toutiao.com/
[8] Google Search Central: Google-Extended Crawler Controls — https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers
[9] llms.txt Proposal Specification — https://llmstxt.org/
[10] OpenAI & Stripe: Agentic Commerce Protocol (ACP) / Instant Checkout in ChatGPT — https://openai.com/index/buy-it-in-chatgpt/
[11] Perplexity Shopping & Merchant Program — https://www.perplexity.ai/hub/blog/shop-like-a-pro
