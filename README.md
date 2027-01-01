# MarketerClaw

**让你已经在用的 AI 助手帮你做营销，把成果交付成文件。** 给它产品资料、目标人群和任务，它可以帮你做市场调研、策划新品上市、写电商详情页和社媒内容，或分析一份订单数据。每个项目的文案、方案和报告都保存在同一个战役目录，可以继续修改、审阅和交接。

MarketerClaw 是一套安装到 AI 助手里的 25 个营销技能，适合独立品牌、电商运营和小型营销团队。AI 助手负责理解需求和撰写内容，内置 Node.js 工具负责查询交付路径、计算指标和检查成稿。

*MarketerClaw is a marketing toolkit for your existing AI agent. Turn a product brief into campaign plans, copy, channel content, or analysis reports and keep the deliverables in your workspace.*

## 快速开始

准备一个已经可用的 AI 助手，以及 Git、Bash 和 Node.js 22 或更高版本。下面以 Codex 为例。

### 1. 下载并安装

```bash
git clone https://github.com/Eleven1111/MarketerClaw.git
cd MarketerClaw
bash ./install.sh --codex
```

### 2. 在助手里发出第一条需求

用 Codex 打开刚克隆的 `MarketerClaw` 文件夹，或在该目录运行 `codex`。在对话框里粘贴下面的示例。也可以直接说明你的产品、受众、渠道和要交付的文件。

> 请用 MarketerClaw 的 `mc-copy` 技能，为「山风周末市集」写一版电商活动页文案。目标读者是在附近办公的上班族。市集周六 11:00–18:00 开放，在东街广场，免费入场，有手作和咖啡摊位。请写主标题、正文、行动号召和两个备用标题。用我提供的事实，保存到 `campaigns/weekend/copy.md`，完成后校验文案并告诉我结果。

### 3. 打开结果，继续迭代

在同一工作区打开 `campaigns/weekend/copy.md`，就能看到可审阅的 Markdown 文案。接着在同一目录里提后续需求，例如「用 `mc-content` 把刚才的文案改成一条小红书笔记，保留活动时间和免费入场信息，保存到 `campaigns/weekend/content/小红书.md`」。后续任务可以引用同一战役里已有的文件。

## 怎么判断建议是否有效

- 用[试投与复盘指南](docs/decision-verification.md)计算保本线和边际获客成本。执行前用 `outcome.mjs record` 登记预测，到期用汇总 CSV 和执行凭据回填。数据留在本地。
- 交付检查分别报告结构、宣称初筛和证据匹配。未发现阻断项时仍要核对宣称依据和数字。API 模式不自动附带品牌记忆。
- [离线评测](evals/README.md)分开统计路由、交付路径和内容质量。当前已有路由基线，真实营销收益与内容盲评结果仍待验证。

## 按任务选择技能

在对话里说清楚任务，也可以把「请用 `mc-技能名`」加在示例前。表中的产物文件名相对于当前战役目录，例如 `copy.md` 会保存到 `campaigns/weekend/copy.md`。同一技能列出多个文件时，产物取决于你提出的任务。

### 调研、品牌与新品策划

| 技能 · 什么时候用 | 可以这样跟助手说 | 你会拿到什么 |
| --- | --- | --- |
| [`mc-cmo`](skills/mc-cmo/SKILL.md) · 目标明确，但还没确定先做哪项营销工作 | 「新品两周后上线，预算有限。我想提高首批成交，帮我判断先做什么、交给哪个技能。」 | 对话里的任务分流、建议优先级和需确认的风险。后续文件由选中的技能交付。 |
| [`mc-orchestrate`](skills/mc-orchestrate/SKILL.md) · 把上市或促销目标拆成一轮战役 | 「为这款通勤杯做四周上市计划。受众是开车通勤的人，首发小红书，预算 2 万元。」 | `brief.md` 收拢目标与约束，`strategy.md` 给出主张、节奏和预算分配，`channel.md` 说明各渠道分工。 |
| [`mc-research`](skills/mc-research/SKILL.md) · 进入新市场前，了解需求、趋势和机会 | 「调研国内通勤杯市场，用有来源的数据梳理价位、用户需求和进入风险。」 | `research.md`，包含行业趋势、目标人群、机会与待验证假设。 |
| [`mc-insight`](skills/mc-insight/SKILL.md) · 从访谈和评论里理解用户行为 | 「根据这 12 份访谈，找出用户在哪些情境下换杯子，列出反例和适合沟通的切入点。」 | `insight.md`，包含使用情境、购买阻力、用户表达和可验证的洞察。 |
| [`mc-monitor`](skills/mc-monitor/SKILL.md) · 对比竞品货盘，或研判一轮舆情 | 「对照这三家竞品的店铺截图，梳理价格带、新品和促销变化，建议接下来盯什么。」 | `monitor.md`，给出价格带、商品或舆情变化及观察重点。竞品分析也可输出 `compete.md`。 |
| [`mc-brand`](skills/mc-brand/SKILL.md) · 回答品牌该为谁服务、怎么被记住 | 「这是我们的产品和两家竞品。给通勤用品品牌做一句话定位、三条表达原则，并写一个品牌故事。」 | `brand.md`，包含目标人群、定位、价值主张及语调。品牌故事可另存 `storyteller.md`。 |
| [`mc-product`](skills/mc-product/SKILL.md) · 把用户需求变成可讨论的产品定义 | 「根据这些访谈，定义一款适合车内使用的通勤杯。列出首用体验、必要规格、取舍和三个命名方向。」 | `product.md`，包含产品简报、关键规格、首用体验和待验证取舍。需要命名时可附域名初筛与商标核查事项。 |
| [`mc-selection`](skills/mc-selection/SKILL.md) · 在多个商品之间决定先测哪款 | 「这里有五款候选商品的采购价、售价和交付条件。结合需求、竞争、利润和合规，推荐试单顺序。」 | `selection.md`，包含各款评分、利润测算、淘汰理由和试单建议。 |

### 文案、创意与内容发布

| 技能 · 什么时候用 | 可以这样跟助手说 | 你会拿到什么 |
| --- | --- | --- |
| [`mc-copy`](skills/mc-copy/SKILL.md) · 写详情页、广告文案或品牌短句 | 「根据规格和实测记录，写一版详情页首屏和两个备用标题，说明使用限制。」 | `copy.md`，包含主稿、备选文案及所需的行动号召。 |
| [`mc-content`](skills/mc-content/SKILL.md) · 按平台习惯改写内容或规划选题 | 「把这份详情页改成三条小红书笔记，分别从通勤场景、使用对比和常见问题切入。」 | `content/小红书.md`，包含选题、开头、正文论据和行动号召。指定多个平台时可分别成稿。 |
| [`mc-poster`](skills/mc-poster/SKILL.md) · 定义宣传海报的文案和版式 | 「给周末市集做一张竖版海报，把地点、时间和免费入场放在首屏，并给我 HTML 预览。」 | `poster.md` 中的文案、布局、配色和对比度检查，或可在浏览器预览的 `poster.html`。 |
| [`mc-aigc`](skills/mc-aigc/SKILL.md) · 为图片或视频生成工具准备素材方案 | 「为通勤杯设计三张场景图和一段 15 秒短视频，写出画面、动作、运镜、声音和生成内容标识。」 | `aigc.md`，包含素材清单、模型建议和可交给生成工具的提示词。 |
| [`mc-kol`](skills/mc-kol/SKILL.md) · 筛选达人并写合作简报 | 「根据这个候选名单和 2 万元预算选达人，给出筛选理由、创作空间、禁区和广告披露要求。」 | `kol.md`，包含筛选标准、合作简报、必交素材和复盘指标。 |
| [`mc-livestream`](skills/mc-livestream/SKILL.md) · 准备一场带货或产品演示直播 | 「排一场 90 分钟新品直播，把货品顺序、主播话术、价格与库存提醒按时间段写清楚。」 | `livestream.md`，包含时间表、商品与人员安排、脚本和指标表。 |

### 搜索、独立站、社群与留存

| 技能 · 什么时候用 | 可以这样跟助手说 | 你会拿到什么 |
| --- | --- | --- |
| [`mc-seo`](skills/mc-seo/SKILL.md) · 诊断传统搜索流量和站点可索引性 | 「检查这个站点的抓取和结构化数据，并把这份关键词表按搜索意图分配到目标页。」 | `seo.md`，包含技术问题、关键词到页面的映射与修复优先级。 |
| [`mc-geo`](skills/mc-geo/SKILL.md) · 改善品牌在 AI 搜索里的可见性 | 「检查这个品牌站的 AI 爬虫访问、实体信息和引用信号，并给我持续监测的指标。」 | `geo.md`，包含可见性检查、内容与引用改进建议、监测指标。 |
| [`mc-dtc`](skills/mc-dtc/SKILL.md) · 规划海外独立站的转化与履约 | 「给面向英国市场的独立站做上线方案，覆盖追踪、商品页、支付、发货与售后。」 | `dtc.md`，包含从流量追踪到站内转化、支付、物流和售后的上线计划。 |
| [`mc-community`](skills/mc-community/SKILL.md) · 运营社群或会员分层 | 「按这份社群活跃与消费数据，设计新成员入群、会员升级与沉默成员召回流程。」 | `community.md`，包含成员分层、升降级门槛、触达话术和运营节奏。 |
| [`mc-retain`](skills/mc-retain/SKILL.md) · 提高复购或判断优惠能否覆盖成本 | 「读取这份订单 CSV，按最近消费、频率和金额分组，找补货时机，再算赠品和包邮后的毛利。」 | `retain.md`，包含客户分群、复购窗口、召回建议及促销利润测算。 |
| [`mc-automation`](skills/mc-automation/SKILL.md) · 设计邮件、私域或其他生命周期触达 | 「设计一条首购后的邮件流程，写出触发、分支、已复购退出、退订抑制和频控规则。」 | `automation.md`，包含触发到退出的流程、发送条件、内容需求和衡量指标，可据此配置到现有平台。 |

### 数据分析、审查与复盘

| 技能 · 什么时候用 | 可以这样跟助手说 | 你会拿到什么 |
| --- | --- | --- |
| [`mc-analytics`](skills/mc-analytics/SKILL.md) · 分析漏斗、检验实验或设计指标看板 | 「用这两组访问和订单数比较转化率，给出显著性、置信区间和下一步实验建议。」 | `analytics.md`，包含计算结果与解读。需要看板设计时可另存 `dashboard.md`，给出指标和预警阈值。 |
| [`mc-diagnose`](skills/mc-diagnose/SKILL.md) · 流量、转化或销量下滑时，找原因和修复顺序 | 「近两周订单下滑。结合这份漏斗数据和活动记录，找出掉量环节、可能根因和验证计划。」 | `diagnose.md`，包含症状、根因假设、验证办法与修复优先级。 |
| [`mc-review`](skills/mc-review/SKILL.md) · 上线前检查品牌一致性和广告声明 | 「按中国市场审查这页文案，标出证据不足的声明、语调问题及需要人工确认的条目。」 | `review.md`，包含发现、评分、阻断项和修改建议。 |
| [`mc-report`](skills/mc-report/SKILL.md) · 把营销结果整理成周报或战役复盘 | 「根据这周目标、预算、订单和各平台数据写周报，解释偏差并排下周行动。」 | `report.md`，包含目标与实际结果、偏差原因、预算表现和后续行动。 |
| [`mc-memory`](skills/mc-memory/SKILL.md) · 让后续项目沿用品牌定位与验证过的经验 | 「初始化品牌记忆，把已确认的品牌定位和这次实验的数据结论记录下来，再检查文件格式。」 | 本地 `memory/brand-memory.md` 或指定品牌的记忆文件，可读取常驻与归档内容、检查格式或预览迁移。 |

## 安装到其他助手或工作区

在仓库目录执行下列命令即可安装。全局安装后可在任意存放营销资料的项目目录中开始对话，脚本默认读写当前工作区的 `campaigns/` 与 `memory/`（也支持 `--workspace <目录>` 或 `MC_WORKSPACE` 环境变量）。

| 助手或目标 | 安装命令 |
| --- | --- |
| OpenClaw（默认） | `bash ./install.sh` |
| Gemini / Antigravity | `bash ./install.sh --gemini` |
| Claude Code | `bash ./install.sh --claude` |
| Codex | `bash ./install.sh --codex` |
| Hermes Agent | `bash ./install.sh --hermes` |
| 当前工作区（含记忆模板初始化） | `bash ./install.sh --local` |
| 指定工作区 | `bash ./install.sh /path/to/workspace` |

**升级**时先在仓库运行 `git pull --ff-only`，再执行原来的安装命令。安装器会校验旧安装来源并无缝升级官方未修改版本；若本地曾手改过技能文件，可加 `--force` 自动备份至 `.mc-backup-<时间戳>/` 后再升级。战役文件和现有品牌记忆会保留。

## 可选深度调研与六项增长专项工具

- **市场调研**。默认一页快扫。试试 `/mc-research 深入研究日本通勤杯，值不值得做？`，或指定 `--mode quick|standard|deep|exhaustive`。工作台可调整档位，重试与草稿会保留选择。
- **结构化研究**。按[调研协议](skills/mc-research/references/research-protocol.md)运行 `research.mjs` 的 `init / plan / record / status / close`。同一目标下核对出处、成交和成本。文件校验通过后仍要看 `decision.ok`。修改论断后可运行 `node scripts/skill-requirements.mjs recheck campaigns/demo E1 E2`，只读检查下游引用。
- **中途收尾**。如果各分支已关闭且没有下一步，停止条件仍未满足，可把 `{"stopReason":"授权数据已用完"}` 作为标准输入传给 `node scripts/research.mjs close campaigns/demo`。实际轮次不足时保留阶段稿。全程失败的分支不能标记完成。
- **工作台资料范围**。模型只起草，本地脚本负责复核。API 模式会发送需求、当前文稿、必要简报和选出的论断摘要。摘要按编号、用途和正文引用排序，保留整条反证。原始订单表、取证位置和账本数值行不自动附带。提交前仍需检查文稿中手填的敏感内容。
- **成交短视频**。试试 `/mc-aigc --mode video-research 拆解两段产品演示，针对不同购买顾虑写两版原创脚本`。工作台点「拆解短视频，设计成交实验」，可在本地标注、生成多渠道分镜、冻结计划并回流结果。见[本地回放与结果导入](docs/video-research.md)。只看传播数据不能证明成交。
- **六项增长专项模式**：`mc-dtc`（`--mode landing`）、`mc-insight`（`--mode voice`）、`mc-retain`（`--mode activation`）、`mc-seo`（`--mode alternatives`）、`mc-product`（`--mode pricing`）、`mc-orchestrate`（`--mode free-tool`），详见 [使用与验证说明](docs/growth-verification.md)。
- **确定性辅助脚本**：`reconcile-orders.mjs`（订单与广告回传对账）、`activation.mjs`（成熟队列激活率）、`pricing-experiment.mjs`（套餐实验净贡献与 SRM）、`voice-evidence.mjs`（脱敏用户原话校验）。

## 高风险决策复核

在研究、策略、渠道、选品和产品稿中，`--finish` 和工作台会对明确的投放、定价、首批采购、流量预测和市场进入建议做额外复核。结果中的 `ok` 表示能否交付文件，`decision.ok` 表示是否通过复核。复核有缺项时仍可保存文件，请暂缓执行并查看 `warnings.decision`。未识别到相关措辞时没有 `decision` 字段。自动检查无法判断证据真伪，也不授予执行权限。

在建议同一句引用与用途匹配的 A/B 级证据，另起行写替代方案、关键反证和止损条件。新增投放还需按同一观察期和币种填写整数金额，扣除退款、履约等变动成本后计算单笔贡献，避免重复扣除投放费。下例仅演示格式，E1 须对应实际台账中的 budget 证据。

```text
建议投放 3000 元 [E1]。
替代方案：保持自然获客，先验证详情页改版
关键反证：付费订单可能只是替代原有自然订单
止损条件：七天后每笔增量订单成本超过 80 元即停
增量订单：50
单笔贡献分：8000
新增成本分：300000
```

此例的增量净贡献为 50 × 8000 − 300000 = 100000 分。结果不大于零时提示暂缓采用。缺数据时保留缺口，不填写猜测值。

## 在浏览器查看战役

在仓库目录运行下列命令，再打开本地看板。看板按战役浏览 Markdown 和 HTML 产物。默认读取仓库里的 `campaigns/`，营销项目在其他目录时，可在启动前把 `MC_WORKSPACE` 设为该项目的绝对路径。 [打开本地看板](http://127.0.0.1:3000)

看板只接受 `localhost`、`127.0.0.1` 和 `[::1]` 的访问。经反向代理、端口转发或自定义主机名访问时，启动前把主机名填进 `MC_ALLOWED_HOSTS`（逗号分隔，不带端口）。反向代理应校验并保留原始 Host（含非默认端口），清除客户端提供的 X-Forwarded-Host，若重新设置则只填单个已登记主机。若两者都被替换为本机地址，看板无法识别外部域名。看板没有登录保护，请勿直接暴露到公网。

```bash
cd webui
npm ci
npm run dev
```

API 模式下，模型因长度上限等原因未写完时，任务记为失败并保留半截稿件。Anthropic 协议的输出上限默认 4096，可用 `MC_API_MAX_TOKENS` 调整（须在模型支持范围内）。

## 开发与验证

核心工具使用 Node.js 内置模块。下面的命令在仓库目录运行。`--finish` 读取快速开始中已经生成的文案。

```bash
node skills/mc-copy/contract.mjs
node scripts/skill-contract.mjs --context mc-copy --slug weekend
node scripts/skill-contract.mjs --finish mc-copy campaigns/weekend/copy.md
node .github/check-skill-manifests.mjs --check
node scripts/check-compliance-refs.mjs --freshness
node --test "tests/*.test.mjs"
```

交付路径、算术统计、记忆权限与时效法规目录由代码维护；各技能的核心策略框架与按需加载模块位于 `skills/mc-*/SKILL.md` 与 `skills/mc-*/references/`。

## 许可

个人非商业使用、安装和修改免费。商业使用和再分发需要版权方书面许可。 [完整许可条款](LICENSE)
