# MarketerClaw

MarketerClaw 是一组可在本地使用的营销技能。你可以用中文或英文描述任务，也可以用 `/mc-copy` 等命令直接指定技能。交付物保存在工作区的 `campaigns/<slug>/` 下，可交给同事继续编辑。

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

例如，在宿主里输入「帮我为周末市集写一份详情页，目标读者是在附近办公的人，放到 `campaigns/weekend`」。若要查看这条请求如何路由、技能可以写哪些文件，或如何校验落盘文案，可以在仓库或安装目录运行：

```sh
node scripts/skill-contract.mjs
node scripts/skill-contract.mjs --route '写一份详情页'
node scripts/skill-contract.mjs mc-copy
node scripts/skill-contract.mjs --finish mc-copy campaigns/weekend/copy.md
```

最后一条命令读取已经写好的文件，检查归属和内容，输出 JSON。阻断项会返回非零退出码。报告还会列出需人工判断的警告。

工具也可以单独使用。例如，比较两组转化数据，或按主题查阅带来源和核验日期的参考资料：

```sh
node scripts/calc-marketing.mjs ab-test --n1 1000 --c1 40 --n2 1000 --c2 52
node scripts/check-compliance-refs.mjs --show mc-review/compliance-eu --match GPSR
```

## 本地看板 · Dashboard

在仓库目录运行以下命令，然后打开浏览器访问本机看板。默认读取仓库的 `campaigns/`，设置 `MC_WORKSPACE` 可改为读取该工作区下的 `campaigns/`。[本机看板](http://127.0.0.1:3000)

```sh
cd webui
npm ci
npm run dev
```

## 许可 · License

个人非商业使用、安装和修改免费。商业使用和再分发需要版权方书面许可。Source-available for personal, non-commercial use. Commercial use and redistribution require written permission. [完整条款 · License](LICENSE)
