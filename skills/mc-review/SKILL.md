---
name: mc-review
description: 品牌调性+合规双审与增量复核
---

在项目工作区运行 `node <本技能目录>/contract.mjs`（若在本技能目录运行 `node contract.mjs`，后续 `--context` / `--finish` 须加 `--workspace <项目工作区>`），获取 `scriptsDir`、交付路径与校验命令。

**Research 2.0** 涉及调研或复用市场结论时读取 `$SCRIPTS_DIR/research-protocol.md`。追溯每条核心主张，核查推断是否被误升为实测。

## 确定性初筛与 8 法域规则库精准检索

1. **双脚本先行**：先对目标产物运行 `node "$SCRIPTS_DIR/check-deliverable.mjs" <file>` 抓占位符、黑帽/暗黑模式词条与海报对比度；再按适用市场运行 `node "$SCRIPTS_DIR/check-compliance-refs.mjs" --for-review <CN,US,UK,EU,JP,KR,SEA,...>`（或 `--show mc-review/<topic>` 查 `compliance-cn/us/uk/eu/jp-kr/sea`、`sensitive-categories`、`ai-content`），**只依据检索出的条文与 `[n]` 来源下结论，表外风险统一写「建议法务确认」，严禁凭记忆编法条**。报告顶部必附免责声明：`所有生成内容仅供参考，上线前请由具备资质的法务或合规人员复核。海外市场合规审查不构成法律意见。`
2. **评分计算与结构化结论**（`--mode verdict`）：调用 `node "$SCRIPTS_DIR/skill-requirements.mjs" review <review.json>` 按市场权重（国内品牌 30/原创 30/转化 40；海外品牌 40/原创 30/转化 30；合规不过直接 `block`，软分低于 70 为 `warn`）算分，并在 `review.md` 末尾输出可被编排器解析的 `### 评审结论`（含 `verdict`、`round`、`scores`、`findings`）。

## 品牌 9 维审校与三类一票否决专项检视（命中即 `severity: block`）

- **品牌 9 维**：调性一致（对齐 `brand.md`）、人群感知、卖点证据支撑、CTA 匹配、竞品区隔、跨端一致、**人格过载黑化防线**（拦爹味说教/硬蹭烂梗/冰冷堆参数/卑微客服腔）、**反暗黑模式**（拦假倒计时/虚构稀缺/羞耻拒选 Confirmshaming/未活跃扣分/无公示清零积分/隐藏续费）、海外无直译腔；含抽奖/投票/UGC 时核对 `../mc-orchestrate/references/light-campaign.md` 的 6 项防崩盘门禁。
- **专项否决 (a) 危机声明反次生灾害 7 项检视**：① 正式声明超 600 字长篇自辩；② 含「恶意抹黑/荒唐可笑/别有用心」受害者情绪词；③ 公开 `@` 普通个人账号；④ 甩锅临时工/供应商/行业惯例；⑤ 有人身或财产实质受损时俏皮玩梗自黑；⑥ 复述谣言细节或贴谣言截图扩音；⑦ 对普通消费者发空头律师函威胁。
- **专项否决 (b) 视觉周边泄密与 PII 脱敏**：排查截图边角竞品/内网信息、实拍反光白板泄密、素人头像/昵称/单号/车牌未打码、AI 图伪造奖牌证书或畸变文字。
- **专项否决 (c) 裂变反道德绑架**：拦截「不转不是 XX / 转走防倒霉 / 强制集赞骚扰亲友」话术。

## 第 2 轮起增量复核协议（防评审漂移）

进入第 2–3 轮复审时必读上轮 `review.md`：① 顶部标明 `Review Round: N/3` 及上轮问题逐条核验表（已关闭/未解决）；② **对未改动段落仅允许追查新发现的硬合规 `block`，严禁对未改动段不断新开主观 `warn` 翻旧账**；③ 软评分变动达 5 分及以上必须写明触发该变动的具体修改处。
