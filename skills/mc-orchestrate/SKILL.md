---
name: mc-orchestrate
description: 战役策划与全链路编排
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。A 档由主助手统一维护研究目录，市场、消费者与竞品调查分工采样，先汇总去重再验收研究报告。复核已产出的洞察和竞品文件，检查暂定品牌定位是否仍成立。进入 B 档前验证研究结论及适用范围，strategy.md 有库必引相关 [E编号]。低置信方案限小规模验证，保留停测条件。Light 直接复用已有资料。

## 模式分诊与按需加载参考模块

- **Light 轻量单战役（默认推荐新品上市/大促/单轮作战）**：加载 `references/light-campaign.md`，依次交付 `brief.md`（可用 `skill-contract.mjs --brief-template` 取骨架）→ `strategy.md` → `channel.md`（排布付费动作前必跑 `domain-decisions.mjs paid-expansion` 锁死阶段颗粒度；含抽奖/投票/UGC 互动必过 6 项防崩盘红蓝对抗门禁）。
- **全景客户旅程与复杂业态**：涉及跨触点交接审计、Dark Social/AI 搜索暗流归因、服务故障补救 SLA 或 B2B/PLG/高客单耐用品旅程时，同步加载 `references/customer-journey-blueprint.md`。
- **A / B / C 全链路自主编排**（从零做品牌 / 全链路一条龙）：
  - **A 档（基础层）**：`mc-brand` + `mc-monitor`（有竞品时）→ `mc-insight` + `mc-research`
  - **B 档（产品与内容层）**：A 档 → `mc-selection` + `mc-product`（实物新品时）→ `strategy.md` + `channel.md` → `mc-content` + `mc-kol` → `mc-copy` + `mc-poster`（需海报时）
  - **C 档（增长、双审与复盘）**：B 档 → `mc-seo` + `mc-geo` + `mc-community` + `mc-automation` + `mc-retain`（有复购时）→ `mc-livestream`（直播时）+ `mc-aigc` + `mc-dtc`（出海时）→ **Step 20 `mc-review`** → `mc-analytics` → `mc-report`

## 无状态断点续跑与独立上下文增量复核环

1. **无状态续跑**：不创建 `.status.json`；直接运行 `node "$SCRIPTS_DIR/skill-requirements.mjs" plan campaigns/<slug> <Light|A|B|C> [competition|physical|new-product|poster|retention|live|overseas]` 扫描磁盘已有产物，定位首个可执行的 `ready` 步骤续跑。
2. **禁止同会话「自己审自己」（Step 20 硬纪律）**：宿主支持子代理时，必须派发 **fresh-context 独立子代理**执行 `mc-review`（仅传入 `campaigns/<slug>/` 路径、适用市场与 `brief.md`，剥离生成阶段的心理锚定）；不支持子代理时须在 `review.md` 顶部标注 `⚠️ 同会话自检模式，上线前须人工独立复核`。
3. **定向回炉与 3 轮熔断**：根据 `review.md` 末尾 `### 评审结论`（由 `skill-requirements.mjs` 解析），若存在 `severity: block` 则仅定向修订被阻断文件的归属技能（不从零重写、不级联重跑下游）；第 2 轮起严格走 `mc-review` 增量复核协议，满 3 轮仍未过则停止自动回炉交人工拍板。
