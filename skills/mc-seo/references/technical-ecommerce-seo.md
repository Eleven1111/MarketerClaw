# 技术 SEO、外链与电商/国际化 SEO 详表（按需加载）

> 归属技能：`mc-seo`

---

## 一、On-Page SEO 核查基线

- **Title**：Google 50–60 字符 / 百度 30–50 字符，核心词前置、全站唯一。
- **Meta Description**：120–160 字符，含核心词与明确点击理由。
- **H1–H6 与 URL**：单页唯一 H1；简短语义连字符 URL（`-` 非 `_`）；图片压缩 + 描述性 Alt；消除孤立页，重要页点击深度 ≤3；避免重定向链与软 404（Google 早已停用 `rel="next/prev"`，分页依赖清晰内链与规范 self-canonical）。

---

## 二、技术 SEO 与 2026 Schema / Core Web Vitals 标准

### Core Web Vitals（2026 现行标准）

| 指标 | 优良线 | 优化重点 |
|------|-------|---------|
| **LCP**（最大内容渲染） | ≤ 2.5s | 首屏图预加载、CDN、SSR、压缩图片 |
| **INP**（下一次绘制交互延迟，已于 2024-03 取代 FID） | ≤ 200ms | 拆分长 JS 任务、减少主线程阻塞、延迟非必要三方脚本 |
| **CLS**（累积布局偏移） | ≤ 0.1 | 图片/广告容器预设宽高比 |

### JSON-LD 结构化数据（2026 准确预期）

| `@type` | 必填字段 | 2026 实际作用（严禁承诺已下线富摘要） |
|---------|---------|--------------------------------------|
| `Product` | `name`、`image`、`offers`（含 `price`/`priceCurrency`） | 价格/库存/评分富摘要 + 购物结果 |
| `Organization` | `name`、`url`、`logo`（推荐 `sameAs`） | 品牌知识图谱实体锚定 |
| `Article` | `headline`、`author`、`datePublished`（推荐 `dateModified`） | 作者与时效性识别 |
| `BreadcrumbList` | `itemListElement` | 面包屑导航展示 |
| `WebSite` | `name`、`url` | 站点名称与实体识别（**Google Sitelinks Search Box 已于 2024-11-21 退役，不得承诺**） |
| `FAQPage` / `HowTo` | `mainEntity` 等 | 仅保留用于语义结构化与 GEO AI 提取（**HowTo 已于 2023-09 退役，FAQ 富摘要已于 2026-05-07 全面退役，不得承诺 Google SERP 展开**） |

- **多语言站点**：每个语言版本各自声明匹配的 `inLanguage` 与规范 `url`，配完整双向 `hreflang`。
- **Staging 子域名误暴露**：排查 `test.`/`staging.`/`dev.`/`preview.`/`beta.`/`uat.`；发现公开且高相似内容 → 优先 Basic Auth 保护，其次 `Disallow: /` + `noindex`。
- **实体 SEO（Entity SEO）**：全网品牌/公司命名一致（以 `brand.md` 为准）+ Wikidata/行业目录/LinkedIn/百度百科建档 + `Organization.sameAs` 绑定 + 独立作者介绍页 + Topic Cluster（支柱页 + 子主题互链）。
- **信任页可达性**：检查 About / Privacy / Terms / Contact（Contact 存在于 `/contact`、About 正文或首页 footer 任一处即通过，不盲目建议新建 `/contact` 页）。

---

## 三、白帽外链与内容 SEO（Topic Cluster）

- **数字 PR**：原创研究/基准报告、可视化数据图、响应记者线索（如 Qwoted / Featured / 国内行业媒体库——原 HARO 已停运重组）。
- **内容与关系外链**：客座专业文章、行业资源页收录、Broken Link Building、Unlinked Brand Mentions 补链、上下游伙伴互链。
- **Topic Cluster**：1 篇 Pillar Page + 多篇子主题 Cluster 双向互链，定期排查关键词蚕食（合并 / 301 / 意图分化）并刷新高流量旧文。

---

## 四、电商 SEO：Amazon COSMO + Rufus 与独立站

### Amazon SEO（COSMO 常识意图图谱 + Rufus AI 导购时代）

Amazon 搜索已从纯关键词匹配（A9/A10）升级为 **COSMO（常识与购买意图知识图谱）+ Rufus（AI 对话式导购）**，排序和推荐同时看转化效率与**场景-属性语义完整度**：
1. **标题（Title）**：移动端前 80 字符核心卖点清晰（品牌 + 核心品 + 关键属性/规格 + 核心场景），禁止堆砌无意义词串。
2. **Bullet Points & A+ Content**：围绕真实使用场景、适配人群、解决的痛点与可验证参数写清楚（让 Rufus 能准确回答「这款适不适合 XX 场景」）。
3. **后台完整属性表（Structured Attributes）+ Search Terms（≤250 字节）**：把材质、尺寸、适用对象、季节、认证等结构化属性全部填满——COSMO/Rufus 高度依赖后台属性与真实 Review/Q&A 里的场景词。
4. **合规评论与站外信号**：Vine 计划 + Request a Review + 真实站外引流；严禁刷评或违规激励好评。

### 独立站 SEO（Shopify / 自建站）

- 变体重复页用 `canonical` 归拢；优先打磨首页（品牌词）→ 核心 Collection 页（品类词）→ 高转化产品页（长尾词）→ 对比/指南博客。

---

## 五、国际化与百度 SEO 差异

- **多市场结构**：优先子目录（`/uk/`、`/de/`）复用主域权重，按本地搜索习惯重做关键词研究（不做直译）。
- **百度 SEO**：ICP 备案 + 大陆/香港节点加速 + 百度搜索资源平台主动推送 sitemap + 优先 SSR（减少纯前端 JS 渲染）+ 避开无法在国内加载的 Google Fonts/GA 资源 + 联动百度百科/知乎/公众号生态。
