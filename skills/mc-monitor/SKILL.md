---
name: mc-monitor
description: 竞品情报、货盘与舆情危机监控
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。按 research/competitors.csv 分类采集头部、中腰部、长尾和免费替代，区分同源分发、赠送下载、挂牌与实付。无样本分母不报全市场排名。已有证据库时在 compete.md 或 monitor.md 引用相关 [E编号]，无库时附链接或标 [推断] 待验证。危机先分流，后补证。

## 三大监控模式分流（同时涉及竞品与负面时，危机 Mode B 优先）

- **Mode A1 · 竞品格局与结构性反打（`--mode competitor`，输出 `compete.md` 或 `monitor.md`）**：加载 `references/competitor-intel.md`，执行竞品去重归类、前置组织/招聘/专利信号扫描、头部路径依赖「结构性反打」检验（对手因既得利益不敢跟的死穴）、品类原型跨象限重构与 C+/A+ 价值曲线重配。
- **Mode A2 · 货盘与价格促销监控（`--mode assortment`，输出 `monitor.md`）**：覆盖 ① 品类热销 Top 10 与主力价格带空白 ② 核心竞品 SKU 调价、上新与高频差评痛点 ③ 近 30 天增速新品共性 ④ 大促日历与我方错峰窗口。
- **Mode B · 舆情流速与危机升格监控（`--mode sentiment`，输出 `monitor.md`）**：按 `domain-decisions.mjs crisis --schema` 采集公开声量，核对 **10 项升格信号**（权威媒体/政务号、头部达人破圈、小时级流速激增、评论一边倒谴责、同类投诉复现、人身/食安/公共利益、高管言行、内部泄密、热搜在榜）与 **5 类公众高敏情绪叠加**（价格刺客、品牌傲慢、安全隐患、劳工权益、身份/文化冒犯，叠加达 2 类即倍增燃点），运行 `domain-decisions.mjs crisis <facts.json>` 输出分流建议供 `mc-diagnose` 处置。

## 数据置信与合规硬红线

1. **推断销量禁作唯一定价依据**：公开检索无法拿到竞品精确后台成交，估算值一律标 `[推断]` 且关键数字须双源交叉印证，严禁单凭 `[推断]` 销量定价格带或宣称「已破圈」（可用 `evidence.mjs` 核验）。
2. **反不正当竞争与隐私边界**：严禁商业诋毁或编造竞品黑料；Mode B 仅采集公开帖文，**严禁挖掘、记录或扩散发帖人个人隐私信息**。
