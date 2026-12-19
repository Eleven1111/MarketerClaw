---
name: mc-community
description: 微信小店、私域与社群运营
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。用户反馈仅留脱敏记录。

## 实测分层、触达门禁与按需参考

- **分工**：`mc-retain` 定「谁值得留与如何提复购/AOV」，`mc-community` 定「私域基建、分层承接与日常运营」，`mc-automation` 定「自动化触发流」。
- **脚本与参考**：有订单 CSV 时先跑 `node "$SCRIPTS_DIR/analyze-csv.mjs" rfm <orders.csv>` 标定分层门槛；单次主动触达前可用 `domain-decisions.mjs contact` 校验退订/客诉挂起/频控；动笔前读取 `references/wechat-global-community.md`（微信小店+送礼物+推客、S/A/B/C 数值升降级、1v1 先跟后带应答卡、听劝回音壁与 Discord/WhatsApp 规范），激励设计对齐 `../mc-retain/references/behavior-stage-incentives.md`（冷人群禁上签到打卡与满减任务）。

## 核心私域规划 5 步（`--mode segmentation`）

1. **社群定位与边界**：一句话定核心人群与独特价值，明确「不是纯发券群/客诉垃圾桶」，划分核心玩家群与外围福利群矩阵。
2. **S / A / B / C 量化升降级（降级必须真执行）**：写出带具体消费倍数、近 90 天活跃与推荐行为的升级条件，以及连续无购/零互动的月度或季度降级线（单次大额不直通 S 级；降级触发无羞耻召回而非拉黑放弃）。
3. **2026 渠道闭环与导流合规**：国内打通「公众号（同步元宝 GEO）+ 视频号 + **微信小店（送礼物蓝包/推客分佣）** + 企微 1v1 + 精选群」，**严守小红书与抖音站内禁私信/评论违规导流站外红线**；海外选 Discord / WhatsApp Business，严控每周主动触达不超过 2–3 次。
4. **首月承接 SOP 与 1v1「先跟后带」应答**：输出 0–30 天企微承接节奏、围绕首用微胜利与真实答疑的周度排期（禁刷屏签到），配齐嫌贵、比价犹豫、怕不适合、等大促四类「先共情跟进、再物理证据带回」应答卡。
5. **合规裂变与听劝回音壁**：设计防黑产老带新/推客机制；**评价晒单奖励严禁以好评为条件**；发起公开「听劝/吐槽征集」必须绑定 T+7 采纳清单与 T+30 落地回音壁。
