# 成交短视频研究 · 本地回放

入口是 `/mc-aigc --mode video-research`，也可说“拆解这条视频，按两个购买顾虑给我的商品做原创方案”。[看片与创作方法](../skills/mc-aigc/references/video-research.md)按需加载。WebUI 从「准备推广内容 → 拆解短视频，设计成交实验」进入。浏览器本地播放原片，每个文件不超过 256 MiB。提交模型会发送简报、链接、文字标注及适用的战役上下文，检查后再提交。

## 从授权视频开始

```sh
node scripts/video-inspect.mjs sample.mp4 --out frames --interval 2 --max-frames 12 --max-bytes 268435456
node scripts/check-compliance-refs.mjs --show mc-content/platform-specs-2026
node scripts/check-compliance-refs.mjs --show mc-review/ai-content
```

省略 `--out` 只读元数据。默认上限 256 MiB，使用新目录，避免覆盖同名帧。以 source 摘要登记样本，让有看图能力的模型打开 JPEG，按 timeSec 记录实见内容。抽帧不能确认声音或镜间连续动作。缺 ffprobe 时查看 gap，缺 ffmpeg 时仅有元数据。链接无法打开时只记缺口，短链未展开会提示可能重复。

规格目录统一覆盖抖音、小红书、B站、微信视频号、TikTok、Instagram Reels、Facebook Reels、YouTube Shorts。建议时长是剪辑起点，实际限制以目标账号和广告版位为准。核对安全区、商业与 AI 披露、音轨许可，分别预览自然入口和广告 CTA。单装 mc-aigc 缺目录时须人工核验。

## 一次跑通

在仓库根目录运行下列命令。示例目录位于 tests/fixtures，读取原片观察记录，不访问线上服务。

```sh
set -eu
F=tests/fixtures/campaigns/video-demo
node scripts/skill-contract.mjs --dispatch "拆解这条视频"
node scripts/skill-contract.mjs --context mc-aigc --workspace tests/fixtures --slug video-demo
node scripts/video-research.mjs "$F"
node scripts/skill-contract.mjs --finish mc-aigc "$F/aigc.md" --mode video-research
node scripts/video-research.mjs "$F" "$F/results.fixture.json"
node scripts/video-workflow.mjs pack "$F"
node --test tests/video*.test.mjs
```

[样本与机制卡](../tests/fixtures/campaigns/video-demo/video-research.json)引用[公开来源清单](../tests/fixtures/campaigns/video-demo/monitor.md)。抽帧观察两段命令行工具演示和一段截图标注演示，原始文件均为无声 GIF，不包含任何第三方画面副本。S2 仅是形式反例。三条都没有相对表现或真实成交依据。百万播放但仅达到同账号中位数的例子只在测试中构造。

[简报](../tests/fixtures/campaigns/video-demo/brief.md)假设销售一堂小班课，[用户阻力](../tests/fixtures/campaigns/video-demo/insight.md)是推断。[两版拍摄稿](../tests/fixtures/campaigns/video-demo/aigc.md)各有一条购买理由。第一条定位重复回传，第二条核算追加预算可能导致的亏损。计算结果来自合成练习账。课堂脚本数字与结果导入夹具是两个独立例子。[对照计划](../tests/fixtures/campaigns/video-demo/analytics.md)需先取得真实 V0、基线与批准预算才能实施。

## 确认订单导入

真实战役在 campaigns 下另建目录，先用 --context 检查上游，按参考文档填写 video-research.json。输入样例见 [results.fixture.json](../tests/fixtures/campaigns/video-demo/results.fixture.json)。另从授权系统导出脱敏数据，勿将示例改名充当实测。实际输入的 kind 为 actual。使用 `node scripts/video-research.mjs campaigns/demo /path/to/authorized-results.json` 只读核验。订单明细保存在战役共享目录之外，不记录用户身份。金额按同币种最小单位计。支持首购与复购，复购用稳定脱敏 buyerId 区分买家数和订单数。不同平台、币种及流量来源分别建实验。

返回未验证时看 blockers，缺订单、未满期、非随机和合成夹具均不能判胜。即使通过仍须人工复核。对账与分流检查无法验证数据提供方的真实性、是否获合法授权或是否真的随机分流。人工将实验 ID、版本、卡 ID、日期、流量口径、失败条件和经核实的汇总写入 analytics.md。后续轮次先保留旧计划快照和失败结果，另用新 ID，禁止把一次结果自动写入记忆。

## 同模型盲评

1. 在新目录执行 `node tests/video-blind.mjs prepare /tmp/mc-video-evaluation`。共同任务 SHA-256 为 `472d8fe999fc75ec4c5edf1e9b36bee01ce38c50a43ece39e57f0ce98ab278ca`。输入只包含简报、阻力、监控、原始观察和教学数字，排除机制卡、成稿与预写实验结论。
2. 隔离同一模型、版本、推理设置和输出上限。一次只给 task.md，另一次只给 mode.md。两组禁止外查。分别保存 direct.out.md 和 mode.out.md，在 usage.json 填模型、设置、总秒数、输入与输出 Token、首稿后返工次数。没有计量时保留 null。
3. 运行 `node tests/video-blind.mjs mask /tmp/mc-video-evaluation`。独立评审只看 review.md，按创意差异、事实准确、可拍性、可测试性逐项判优或平局并举证，再用 key.json 揭盲。若只是格式更长、事实退步或多耗资源而无明确增益，维持可选模式，删减额外要求。单个任务不能推出普遍优势。此处只验证打包和随机化流程，尚无独立生成或盲评结果。

## 决策日志

- 选择在 aigc.md 旁放一份 video-research.json。相较按阶段拆成多份台账，单文件让一条样本和两版脚本共用引用，避免重复写入。实验汇总沿用 analytics.md。
- 每轮同期两组。不同购买理由逐轮对照，保留每轮计划与结果，避免把多次独立比较解释为多臂检验。

## 从样本到复核

从战役页的 AIGC 步骤打开短视频工作台，或从首页进入后选择战役。系统自动读取台账与当前轮次。先在「样本与时间码」确认授权并添加来源，在「原创方案」选择平台和用途即可起草。浏览器播放器供人工标注，不会把原片传给模型。结构示例见[演示台账](../tests/fixtures/campaigns/video-demo/video-research.json)。

在「战役资料」填写比较标准、天数、小时差、最低样本数和最低传播倍数。首次保存后锁定标准。倍数默认 1.5，须大于 1，达到门槛且经人工复核才可标为传播。追加样本后自动重读，重复来源复用原 ID。原始台账只在高级折叠区编辑。

在「实验与复核」冻结已备好的计划。简报、洞察、监控或竞品文档、创意、实验设计、样本与基线都参与冻结。修改后另开实验 ID。上传脱敏报表，填写编号，系统自动附上冻结指纹和最新结果摘要标识。填写复核人、范围、判断依据、最强反例、下一步与结论。CLI 仍按下表传入参数。

主指标为 buyers 时，候选要求双侧 p < 0.05 且 95% 置信区间下界大于零。重复导入相同汇总不增加查看次数。多次查看不同累计结果后，须先做统计校正再勾选确认，脚本不替人计算序贯校正。分流异常、未成熟、未对平或缺变动成本均阻断。所有候选须净贡献为正且单位增益为正。可在计划中设置正整数 `maxCostPerOrder`（同币种最小单位），实验组 CPA 超限或无法计算均不能列为候选。授权、实拍及官方资料核验均属人工声明。

| 动作 | 输入与输出 |
|---|---|
| intake | 首次提供 policy 和 samples。支持 URL 数组或已授权的标注记录。后续只追加新来源 |
| load / save | 读取、更新带 revision 的 data。冲突、重绑定 ID、改动基线规则会被拒绝 |
| channels / pack | 取平台创作指引，或导出逐镜头制作包与待核项。不会调用付费渲染 |
| freeze | 检查 aigc.md 与 analytics.md，冻结实验 ID、来源、计划、版本与成稿摘要 |
| record | 读取外部结果 JSON，增加 fingerprint 和 reportId。只把汇总写入 video-rounds 目录 |
| review / history | 复核最近一次导入结果，保留失败、反例和适用范围。候选不自动写品牌记忆 |

以下命令在临时目录演示冻结与回流，使用合成数据，不操作真实战役。

```sh
set -eu
T=$(mktemp -d)
cp -R tests/fixtures/campaigns/video-demo "$T/demo"
node scripts/video-workflow.mjs freeze "$T/demo" > "$T/frozen.json"
node -e 'const p=process.argv[1];console.log(JSON.stringify({...require(p+"/demo/results.fixture.json"),fingerprint:require(p+"/frozen.json").fingerprint,reportId:"Demo1"}))' "$T" > "$T/input.json"
node scripts/video-workflow.mjs record "$T/demo" "$T/input.json" > "$T/result.json"
node -e 'console.log(JSON.stringify({digest:require(process.argv[1]).digest,reviewer:"Demo",scope:"演示",reason:"夹具无销售依据",counterexample:"S2",next:"补充实测",outcome:"inconclusive"}))' "$T/result.json" > "$T/review.json"
node scripts/video-workflow.mjs review "$T/demo" "$T/review.json"
node scripts/video-workflow.mjs history "$T/demo"
```

复购实验按确认订单收入求和，同一买家只计一次购买转化。每单获客投入按 spend 除以确认订单数，零分母留空。仅购买转化率进行现有双组统计检验，净贡献与成本的变化为描述值。冻结记录用于防止误用旧版本，不能替代外部审计。浏览器导入结果上限 8 MiB，大文件用 CLI。
