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

## 按任务选择技能

把下表中的示例作为提需求的起点。可以用自然语言描述任务，也可以在对话里直接指定技能名。一个项目可以从单份文案开始，再逐步补齐策划、内容和复盘。

| 我想做什么 | 可以这样跟助手说 | 技能与典型产物 |
| --- | --- | --- |
| 了解市场和竞争对手 | 调研通勤杯市场，梳理主要价位、竞品主张和可验证的需求。 | `mc-research` → `research.md`；`mc-monitor` → `monitor.md` |
| 给新品做上市计划 | 为这款新品做上市策划，明确受众、目标、时间和渠道。 | `mc-orchestrate` → `brief.md`、`strategy.md`、`channel.md` |
| 产出详情页、社媒或海报 | 基于现有品牌资料，写详情页首屏，再做一份小红书发布稿。 | `mc-copy` → `copy.md`；`mc-content` → `content/小红书.md`；`mc-poster` → `poster.md` 或 `poster.html` |
| 改善搜索和独立站体验 | 检查这个网站的抓取信号、页面元信息和结构化数据，给出修复顺序。 | `mc-seo` → `seo.md`；`mc-geo` → `geo.md`；`mc-dtc` → `dtc.md` |
| 从经营数据找问题 | 根据两组流量与转化数据比较版本表现，列出下一轮实验。 | `mc-analytics` → `analytics.md`；`mc-diagnose` → `diagnose.md` |
| 审查或复盘营销成果 | 审查现有交付物的品牌一致性和广告声明，标出需要人工确认的内容。 | `mc-review` → `review.md`；`mc-report` → `report.md` |

还可用品牌、造品、选品、达人营销、直播、社群、留存和自动化等技能。 [浏览全部技能](skills/)

## 安装到其他助手

在仓库目录执行与你的助手对应的命令。安装后重新打开助手，并在存放营销资料的项目目录中开始对话。

| 助手或目标 | 安装命令 |
| --- | --- |
| OpenClaw | `bash ./install.sh` |
| Claude Code | `bash ./install.sh --claude` |
| Gemini / Antigravity | `bash ./install.sh --gemini` |
| Codex | `bash ./install.sh --codex` |
| Hermes Agent | `bash ./install.sh --hermes` |
| 指定工作区 | `bash ./install.sh /path/to/workspace` |

**升级**时先在仓库运行 `git pull --ff-only`，再执行原来的安装命令。安装器会替换已安装的 `skills/mc-*` 目录，升级前应备份自己修改过的技能。战役文件和现有品牌记忆会保留。

## 在浏览器查看战役

在仓库目录运行下列命令，再打开本地看板。看板按战役浏览 Markdown 和 HTML 产物。默认读取仓库里的 `campaigns/`，营销项目在其他目录时，可在启动前把 `MC_WORKSPACE` 设为该项目的绝对路径。 [打开本地看板](http://127.0.0.1:3000)

```bash
cd webui
npm ci
npm run dev
```

## 开发与验证

核心工具使用 Node.js 内置模块。下面的命令在仓库目录运行。`--finish` 读取快速开始中已经生成的文案。

```bash
node skills/mc-copy/contract.mjs
node scripts/skill-contract.mjs --context mc-copy --slug weekend
node scripts/skill-contract.mjs --finish mc-copy campaigns/weekend/copy.md
node --test "tests/*.test.mjs"
```

交付路径和校验规则由代码维护。电商详情页盲测及离线复现步骤见报告。 [审计与盲测报告](.codex/evals/REPORT.md)

## 许可

个人非商业使用、安装和修改免费。商业使用和再分发需要版权方书面许可。 [完整许可条款](LICENSE)
