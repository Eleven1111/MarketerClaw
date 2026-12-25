# 六项增长能力的使用与验证

保留 25 个技能和现有交付文件。先运行 `node scripts/skill-contract.mjs --dispatch "请求"`，用返回的 skill 查上下文。若返回 mode，将它传给最终的 --finish。以落地页为例：

```bash
node scripts/skill-contract.mjs --dispatch "逐屏诊断落地页"
node scripts/skill-contract.mjs --context mc-dtc --slug demo
# 将审计写入 campaigns/demo/dtc.md 后执行
node scripts/skill-contract.mjs --finish mc-dtc campaigns/demo/dtc.md --mode landing
```

专项字段按「字段名：内容」分行。表格使用技能说明里的列名。工作台仅有草稿时，检查器在对应文件里识别两项不同的专项标签后启用检查。缺少标签的自由文本可能无法自动识别，集成方应显式传 mode。

## 逐项回放

基线为本轮开始时的本地工作区副本，含此前的转化追踪与实验门槛改动。测试将同一份稿件交给同一文件的负责人，采用各版路由返回的模式。旧版没有对应模式，故走原有默认检查。这样的比较单独检验了路由和交付校验。

| 优先级与入口 | 旧版放行的单处缺陷 | 新版结果与后续动作 |
|---|---|---|
| P0 [落地页](../skills/mc-dtc/SKILL.md) · landing · dtc.md | 信任模块没有可见证据 | 拦截空证据。按首屏、信任、行动列假设与验证指标，交文案技能只改一个变量 |
| P0 [用户原话](../skills/mc-insight/SKILL.md) · voice · insight.md | 把迁移顾虑改成付款承诺 | 核对同目录 voice.json，拦截改写。仅明确许可的候选进入人工复核 |
| P1 [首次价值](../skills/mc-retain/SKILL.md) · activation · retain.md | 缺少观察窗口 | 拦截。模拟 3 人注册，2 人观察满 24 小时，1 人激活，耗时中位数 10 分钟 |
| P1 [替代与对比页](../skills/mc-seo/SKILL.md) · alternatives · seo.md | 将来源待核实的竞品能力写成不支持 | 拦截，保留未知并交竞品监测补查。另查两方来源、日期、迁移成本与对方优势 |
| P1 [定价与套餐](../skills/mc-product/SKILL.md) · pricing · product.md | 缺少护栏 | 拦截。两组各 1000 人时，原转化检验判定 10% 到 16% 显著提升，新计算同时显示每人净贡献从 6 元降至 3 元，建议维持原案 |
| P2 [免费工具获客](../skills/mc-orchestrate/SKILL.md) · free-tool · channel.md | 强制提交邮箱解锁结果 | 拦截。模拟 1000 人开始、800 人完成、120 人留资，仅 2 人合格。总成本 300 元，每条合格线索 150 元，超过 60 元上限，停止试点 |

## 复算与边界

```bash
node tests/growth-replay.mjs
# 有升级前工作区副本时，使用同一回放脚本指向副本根目录
node tests/growth-replay.mjs /path/to/previous-checkout
node --test tests/growth.test.mjs tests/voice-evidence.test.mjs tests/activation.test.mjs tests/pricing-experiment.test.mjs
```

六条核心请求的专项直达为 0/6 → 6/6。六份明显缺项稿和六份单处缺陷稿合计拦截 0/12 → 12/12。完整对照稿通过 6/6 → 6/6。另有十二条改写请求用于调试和回归，最终全部命中。否定、混合请求、显式技能与单纯文案改写另有测试。

以上为构造样例。结构检查不能判断证据真伪、引语上下文或全部强制留资措辞。原话需先人工脱敏，使用单行摘录。费用完整性、观察期和随机分配依赖输入记录。定价汇总数据仅支持描述每人净贡献差。没有测量真实获客、留存或利润提升。
