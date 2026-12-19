---
name: mc-dtc
description: 海外独立站全栈蓝图
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。跨市场假设须核对本地支付和履约。

## 实测探测、关税利润核算与按需参考

1. **站点与利润实测先行**：已有独立站时必跑 `node "$SCRIPTS_DIR/check-site-signals.mjs" <URL>` 与 `check-schema.mjs`；涉及直邮/海外仓、美国取消小额免税（de minimis）或欧盟每项 3 欧元临时关税时，必跑 `node "$SCRIPTS_DIR/calc-marketing.mjs" unit-econ`（传入支付费率、退货率与关税/VAT）核算真实保本 ROAS，并用 `domain-decisions.mjs paid-expansion` 校验扩量资格。
2. **按需加载与跨技能边界**：读取 `references/dtc-stack-localization.md`（技术栈、页面转化落位、本地支付与关税、T-A-S-C 售后与 MEURO 渠道扩张）；深度技术 SEO 交 `mc-seo`、AI 搜索与 ACP 交 `mc-geo`、自动化触达交 `mc-automation`、法域终审交 `mc-review`。

## 海外独立站全栈 6 步蓝图（`--mode blueprint`，按 ICE 排优先级）

1. **建站与合规追踪基建**：选定 Shopify（Checkout Extensibility + Web Pixels + Markets）或 Headless 架构，配齐 GA4 Consent Mode v2 与服务端 CAPI / Events API。
2. **转化页面工程与行为阶段落位**：按首页 / PDP / 广告专属 LP / Checkout 拆解信任与摩擦消除点；**严格匹配流量冷暖阶段**（冷流量禁止首屏强弹折扣窗，暖流量严禁使用虚假倒计时或虚构低库存）。
3. **流量矩阵与 L1 锁死门禁**：冷启动期锁死 L1 精准痛点词与种子人群包，CPA/ROAS 与首波复购未达标前严禁泛通投，配合 Meta ASC / TikTok GMV Max 与合规送测评价（须明确披露激励关系）。
4. **本地化支付、DDP 履约与 2026 合规**：配齐区域主流支付（如德区 Klarna 替代已退役 SOFORT）、透明 DDP 含税运费、隐私/退换/无障碍法律页及欧盟 **EU GPSR**（欧盟负责人与当地语言安全警告）。
5. **售后与多渠道防蚕食扩张**：搭建三层自助客服 + T-A-S-C 客诉沟通；进驻 Amazon/线下前过 MEURO 评估并设 90 天防蚕食测试窗口。
6. **分阶段上线排期**：按 P0 基础合规建站 → P1 种子流量验证 → P2 CRO 迭代 → P3 多国扩量推进。
