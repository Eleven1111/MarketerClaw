---
name: mc-seo
description: 规划自然搜索关键词、技术优化、替代方案对比页和电商搜索内容。AI 引用可见性用 mc-geo。
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

## 实测脚本先行与边界声明

- **分工**：`mc-seo` 管传统搜索与电商站内搜索（Google / 百度 / Amazon / Shopify）；AI 搜索引用与导购交 `mc-geo`，品牌实体命名对齐 `brand.md`。
- **有站点 URL 时必跑实测脚本**（`--mode technical`）：运行 `node "$SCRIPTS_DIR/check-site-signals.mjs" <URL>` 与 `node "$SCRIPTS_DIR/check-schema.mjs" <页面URL>`，实测结果标 `[实测·check-site-signals]` / `[实测·check-schema]`；如实声明脚本仅做静态 HTTP 抓取（SPA 客户端注入的 JSON-LD 需提示用浏览器核查），遇反爬或 SSRF 拦截如实退回 `[推断]` 绝不伪造通过。
- **按需加载参考**：读取 `references/technical-ecommerce-seo.md`（CWV `INP ≤ 200ms` 优化、2026 Schema 有效类型与已退役 FAQ/HowTo 富摘要边界、Topic Cluster 与白帽数字 PR 外链、Amazon COSMO 常识意图图谱 + Rufus AI 导购优化、百度与多语言 `hreflang` 差异）。

## 核心执行四模块（行动项统一按 ICE 降序排列）

1. **关键词四层意图映射（`--mode keyword`）**：① **品牌防守词**（含 `vs 竞品` → 首页/诚实对比页）② **品类核心交易词**（→ 核心 Collection/品类页）③ **问题与评测调研词**（→ 选购指南/对比长文）④ **具体场景痛点长尾词**（冷启动首选 → 细分 PDP/专题页）；输出完整关键词地图（关键词、搜索量含置信标记、竞争度、意图、当前排名、目标页、ICE）与竞品 Keyword Gap。
2. **技术与页面健康度落表**：逐项核验 `robots.txt`、`sitemap.xml`、测试环境子域名意外暴露、On-Page 元信息、`canonical`/`hreflang`、信任页完整性与 `Product`/`Organization`/`Article`/`BreadcrumbList` 结构化数据。
3. **内容 Cluster、白帽外链与电商站内搜索**：规划支柱页 + 子话题内链矩阵；Amazon 重点围绕 COSMO 15 类常识关系（使用场景/人群/搭配/痛点）重写标题、五点、后台属性与 A+ 问答以喂给 Rufus（严禁操控评论或塞无关词）。
4. **SEO 经营度量**：追踪自然流量、非品牌词占比、自然转化与自然 CAC、CWV 达标率。

## 竞品替代页与对比页（`seo.md`，`--mode alternatives`）

复用 `monitor.md`、`compete.md` 与 `product.md`。逐行写「搜索意图：…」「适合对方：…」「迁移成本：…」，随后至少比较两个不同决策维度（表头：`| 维度 | 我方 | 对方 | 我方来源 | 对方来源 | 核验日期 |`）。日期用 `YYYY-MM-DD`，缺证据一方标「未知」（严禁推断为不支持），交 `mc-monitor` 补查。
