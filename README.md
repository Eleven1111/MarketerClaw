# MarketerClaw

MarketerClaw 提供 25 项本地营销技能，覆盖研究、品牌、内容、渠道和复盘。用中文或英文描述任务，或通过 `/mc-copy` 等命令直接指定技能。代理把交付物写入工作区的 `campaigns/<slug>/`，可继续编辑或在本地看板查看。

MarketerClaw helps your agent produce campaign files from a marketing brief. Its Node.js tools route requests, calculate metrics and check deliverables. The optional local dashboard lets you browse the results.

## 安装与升级 · Install and upgrade

在仓库目录执行以下命令可安装到 OpenClaw。核心命令行工具使用 Node.js 22+，只依赖内置模块。

```sh
./install.sh
```

也可以从 GitHub 安装当前发布的主分支。以下示例选择 Codex。

```sh
curl -fsSL https://raw.githubusercontent.com/Eleven1111/MarketerClaw/main/install.sh | bash -s -- --codex
```

| 安装参数 | 目标位置 |
| --- | --- |
| 无参数 | `~/.openclaw` |
| `--codex`、`--claude`、`--gemini`、`--hermes` | 对应宿主的配置目录 |
| `--local` | 当前工作目录 |
| 自定义目录路径 | 指定的工作区 |

升级时重跑同一安装命令。安装器会替换所选 `skills/mc-*` 目录。升级前请备份自行修改的技能。已有的战役文件和个人品牌记忆会保留。

## 使用 · Run a campaign

在宿主的工作区里输入一条营销需求。例如「帮我为周末市集写一份电商详情页，目标读者是在附近办公的人，战役目录用 `campaigns/weekend`。」

在仓库或安装目录可以直接查看路由、交付路径和成稿校验。

| 命令 | 用途 |
| --- | --- |
| `node scripts/skill-contract.mjs --dispatch '写一份详情页'` | 返回入口 `mc-cmo` 与建议技能 `mc-copy`。显式指定 `/mc-copy` 时直接进入该技能。 |
| `node skills/mc-copy/contract.mjs` | 查询该技能的产物、可用模式和校验命令。 |
| `node scripts/skill-contract.mjs --context mc-copy --slug weekend` | 返回已有的上游文件和交付路径 `campaigns/weekend/copy.md`。 |
| `node scripts/skill-contract.mjs --finish mc-copy campaigns/weekend/copy.md` | 读取已写好的文案，校验文件归属和内容，输出 JSON。遇到阻断项时返回非零退出码。 |

工具也可以单独使用。例如，比较两组转化数据，或按主题查阅带来源和核验日期的参考资料：

```sh
node scripts/calc-marketing.mjs ab-test --n1 1000 --c1 40 --n2 1000 --c2 52
node scripts/check-compliance-refs.mjs --show mc-review/compliance-eu --match GPSR
```

## 可执行规则与盲测 · Executable rules and evaluation

技能入口只保留发现与调用所需的信息。Node.js 命令维护路由、交付路径和质量检查，根指令与技能指导的字节数减少了 **99.1%**。

在中文电商详情页任务中，移除原指导后，六次运行都写出了评审认可的文案，但用了错误的文件名。加入可执行的路径查询后，第二轮六次运行均正确交付并获得 **12/12**。其中三次额外提供了 CMO 和文案指导，得分相同。结果来自这一项任务。报告包含测试条件、逐文件读取记录和离线复现方法。 [审计与盲测报告](.codex/evals/REPORT.md)

## 本地看板 · Dashboard

在仓库目录运行以下命令，然后打开浏览器访问本机看板。默认读取仓库的 `campaigns/`，设置 `MC_WORKSPACE` 可改为读取该工作区下的 `campaigns/`。[本机看板](http://127.0.0.1:3000)

```sh
cd webui
npm ci
npm run dev
```

## 许可 · License

个人非商业使用、安装和修改免费。商业使用和再分发需要版权方书面许可。Source-available for personal, non-commercial use. Commercial use and redistribution require written permission. [完整条款 · License](LICENSE)
