# 海外独立站技术栈、转化、支付物流、税务与渠道扩张详表（按需加载）

> 归属技能：`mc-dtc`

---

## 一、建站选型与 2026 技术基建

| 阶段 / 需求 | 推荐方案 | 2026 关键技术配置 |
|------------|---------|------------------|
| 0→1 起步（月 GMV <$50K） | Shopify Basic / Standard | 启用 **Shopify Checkout Extensibility** 与 **Web Pixels（Customer Events 沙盒）**（取代已弃用的 `checkout.liquid` 与 Additional Scripts） |
| 多市场成长（$50K–$500K） | Shopify + Managed Markets | 子目录多语言/本地货币 + **GA4 Consent Mode v2**（欧盟/英国必配，否则广告再营销与转化建模失效） |
| 规模化 / 高度定制（>$500K） | Shopify Plus 或 Headless (Next.js + Storefront API / Medusa) | 服务端 CAPI（Meta Conversions API / TikTok Events API / Google Enhanced Conversions） |
| 内容驱动型品牌 | WooCommerce（高性能托管） | 完整 SEO 架构，配合 `mc-seo` |

- **必装工具栈**：GA4 + GTM (Consent Mode v2)、Google Search Console、Microsoft Clarity、Klaviyo/Omnisend、Judge.me/Loox、Gorgias/Zendesk、Shopify Payments/Stripe。
- **技术 SEO / CWV 交由 `mc-seo` 统一审计**：目标 `LCP ≤ 2.5s`、`INP ≤ 200ms`（已取代 FID）、`CLS ≤ 0.1`；有真实 URL 时必跑 `scripts/check-site-signals.mjs` 与 `check-schema.mjs`。

---

## 二、站内转化与流量行为阶段落位

1. **首页**：3 秒价值主张 Hero + 社会证明条 + 3–6 个核心 SKU 卡片 + 真实 UGC + 底部退换/物流信任区。
2. **PDP**：5–8 张场景/细节/尺寸参照图 + 15–30s 演示视频 + 价格锚点/分期（Klarna/Afterpay）+ 可视化变体选择 + 吸顶/吸底 Add to Cart + 带图评价筛选 + 产品 FAQ。
3. **广告落地页 (LP)**：无顶部导航、单一 CTA、严格与广告素材 Message Match、移动优先。
4. **流量行为阶段 × 页面激励落位**（详表见 `skills/mc-retain/references/behavior-stage-incentives.md`，减摩擦 Cons 优先于砸折扣）：
   - **思考期（冷流量 3–8 秒）**：认知钩子 + 社会证明 + 退换兜底放 Hero / 主图前 3 张 / 轻提示条；**禁止首屏强弹窗领券或强制填手机号**。
   - **准备期（暖流量深读）**：量化对比表 + 带图评价筛选 + 小样试用放 PDP/LP 中段与 FAQ；**禁止假倒计时或高频浮窗打断**。
   - **行动/维持期（已购老客）**：3 分钟首用指引 + 真实补货周期提醒嵌在订单追踪页 / 包裹开箱卡 / 会员核销页。
5. **结账页 (Checkout) 与购后感谢页**：Guest Checkout、地址自动补全、尽早透出运费与 DDP 关税、信用卡 + PayPal + Apple/Google Pay + 本地支付（避免优惠码输入框喧宾夺主）；购后感谢页可嵌 1 题选填**自报归因（HDYHAU）**交叉校准 Dark Social 与 AI 搜索贡献。

---

## 三、2026 流量获取与付费投流范式

- **冷启动（月预算 <$10K）**：
  - **四阶竞争势能买量门禁锁死 L1**：与 `mc-orchestrate/references/light-campaign.md` 互锁——单品验证期仅投精准痛点长尾词、防坑场景词与种子人群包，CPA/ROAS 与首波复购未跑通前**禁止**扩投泛品类大词或全站泛通投。
  - **Meta Ads**：优先使用 **Advantage+ Shopping Campaigns (ASC)** 与宽泛素材测试（创意决定定向），每周迭代 2–3 组原生 UGC 素材，配合服务端 CAPI。
  - **TikTok Ads / Shop**：测试 **Spark Ads** 与 **TikTok GMV Max** 全托管算法投流。
  - **Google Ads**：品牌词防守 + 高意图 Search/Shopping（转化积累后再开 PMax）。
  - **pLTV 早期价值回传（Value-Based Bidding, VBB）**：首购/注册后 7–14 天内基于高潜早期特征（正价购入高 LTV 入口 SKU、多件连带、完成首用激活或绑定私域）输出预测价值分档，经服务端 CAPI / Events API 回传给 ASC / PMax / GMV Max，引导算法竞价高终身价值客群而非一次性深折羊毛党。
  - **评价冷启动合规**：送测换评价不得要求好评且须披露获赠；带图评价奖励不得以好评为前提且须披露激励（Amazon 除 Vine 外禁止激励评价）。

---

## 四、多市场本地化、支付、物流与 2026 税务/合规

- **跨市场品牌感知校准（衔接 `mc-insight` / `mc-brand`）**：高关税或汇差推高本地终端售价时，同步复核是否触发「经济阶层原型漂移」（本土普惠/创新人设被迫滑向昂贵排他感知），并在区域层做 L1–L3 表现形态与视觉符号重译，配合定期**国别词汇联想审计（Associative Audits）**动态纠偏。

### 支付方式（2026 现行）

| 市场 | 必接主流支付 | 补充 |
|------|------------|------|
| 美国 | Visa/MC/Amex + PayPal + Apple/Google Pay + Shop Pay | Klarna / Afterpay / Affirm |
| 英国 | 信用卡 + PayPal + Apple Pay + Klarna | Clearpay |
| 德国 | 信用卡 + PayPal + **Klarna（原 SOFORT 已并入退役）** + SEPA / Wero | Apple Pay |
| 法国 | 信用卡 + Carte Bancaire + PayPal + Apple Pay | Klarna |
| 日本 | 信用卡 + PayPay + 便利店支付 + 代引 | Amazon Pay |
| 韩国 / 东南亚 | 韩国：Kakao/Naver Pay/Toss；东南亚：GrabPay/GCash/ShopeePay/COD | 本地银行转账 |

### 物流与 2026 关税实务（测算利润必跑 `calc-marketing.mjs unit-econ`）

- **美国**：测试期云途/燕文直发，规模化切 **ShipBob / Flexport Fulfillment（原 Deliverr 已并入重组）/ FBA MCF**。注意美国 **$800 小额免税（de minimis）已于 2025 年暂停**（中国/香港 2025-05-02 起，全球 2025-08-29 起），直邮测款必须计入关税（优先 DDP 含税到门）。[1]
- **欧盟**：英欧分仓；VAT €150 以下用 IOSS；**2026-07-01 起取消 €150 以下免关税**，改为按商品税目每项征 €3 临时关税（至 2028-07-01）[2]；**强制满足 EU GPSR（欧盟负责人信息 + 当地语言安全警告，2024-12-13 生效，可通过 `node "$SCRIPTS_DIR/check-compliance-refs.mjs" --show mc-review/compliance-eu` 查询）**；Cookie Consent 须配合 Consent Mode v2；遵循 EAA 无障碍法规。
- **澳洲**：A$1,000 及以下低价值进口境外卖家代收 10% GST（对澳销售达 A$75,000 须注册）。[3]

---

## 五、售后体验（T-A-S-C）与渠道扩张（MEURO）

- **三层自助客服**：L1 FAQ/物流追踪（拦截 60%+）→ L2 订单态 AI 客服（20%+）→ L3 真人处理客诉/高价值客户。
- **T-A-S-C 危机沟通**：Transparent（透明）→ Acknowledge（承认）→ Solve（方案+时间表）→ Compensate（超预期补偿）。
- **MEURO 渠道扩张评分**（`M×0.25 + E×0.25 + U×0.15 + R×0.20 + O×0.15`）：>7.0 启动 90 天测试，5–7 解决约束再进，<5 暂缓；上线后监控独立站自然流量与客户重叠度（蚕食 >30% 须调整定价与货盘区隔）。

> 税务核实来源（2026-09-25 核验）：
> [1] CBP: https://www.cbp.gov/sites/default/files/2025-08/factsheet_suspension_of_duty-free_de_minimis_treatment.pdf
> [2] European Commission: https://commission.europa.eu/news-and-media/news/ensuring-fairness-and-safety-eur3-customs-duty-low-value-parcels-2026-06-29_en
> [3] ATO: https://www.ato.gov.au/businesses-and-organisations/international-tax-for-business/gst-for-non-resident-businesses/gst-on-low-value-imported-goods
