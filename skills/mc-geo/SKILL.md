---
name: mc-geo
description: AI 搜索可见性与 GEO 优化
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。记录模型、日期与可复查引用。

## 站点爬虫实测与 2026 AI 引擎目录查询

1. **有 URL 时必跑实测**：先运行 `node "$SCRIPTS_DIR/check-site-signals.mjs" <URL>`（获取 10 大 AI 爬虫放行矩阵与 `/llms.txt` 实况）及 `node "$SCRIPTS_DIR/check-schema.mjs" <页面URL>`。
2. **2026 引擎与导购目录查询**：运行 `node "$SCRIPTS_DIR/check-compliance-refs.mjs" --show mc-geo/geo-engines-2026` 获取海外（Google AI Overviews/AI Mode、ChatGPT Search & ACP、Perplexity、Claude）与国内（**腾讯元宝/微信公众号信源、DeepSeek、豆包、夸克、小红书站内 AI**）信源偏好及爬虫分层规则。

## 五大 GEO 核心优化模块（`--mode audit`，修复项按 ICE 降序）

1. **四类查询可见度基线扫描**：针对目标市场引擎测试 ① 品牌名直搜 ② `{品类} 推荐` ③ `{品牌} vs {竞品}` ④ `{具体场景/人群} 怎么选`，区分已引用、未覆盖、被竞品压制与事实幻觉四类现状。
2. **内容可引用性五特征改造（LLM 提取偏好）**：① **声明 + 独立可核验出处**（严禁编造虚假调研百分比或伪造机构背书）② 自有实测/白皮书一手增量信息 ③ 首段即清晰锚定「品牌名 + 品类 + 唯一性定位」（与 `brand.md` 同口径）④ 结构化对比表、量化参数与真实 FAQ ⑤ 显式标注发布/更新日期与测试口径。
3. **双层爬虫治理与 Agentic Commerce 接入**：将**实时检索爬虫**（`OAI-SearchBot`、`ChatGPT-User`、`PerplexityBot`、`Claude-SearchBot`、`Bytespider` 等，确保放行且核心事实无登录墙）与**模型训练爬虫**（`GPTBot`、`ClaudeBot`、`Google-Extended` 等，按版权策略独立开关）分开配置，按需部署 `/llms.txt`；电商独立站同步核查商品结构化 Feed、退换运费透明度，评估接入 ChatGPT Instant Checkout (ACP) 与 Perplexity Merchant Program。
4. **Tier 1–3 内容布局**：Tier 1 官网权威实体页 + 诚实对比页（国内同步发微信公众号喂元宝信源）→ Tier 2 品类深度指南与第三方测评引用 → Tier 3 自然语言长尾问答。
5. **监测与 AI 幻觉三步纠正**：持续追踪引用率、推荐顺位与 AI Referrer 转化；发现价格/定位幻觉时立即发布官网结构化更正页 + 更新外部权威信源/公众号 + 刷新 Merchant/Webmaster 数据源。
