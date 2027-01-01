# 营销任务离线评测

历史实验见 `git show 431187b:.codex/evals/REPORT.md`。当时一项详情页任务中，六份稿件因路径错误得零分，单看内容却都通过了四项编辑标准。本工具沿用匿名评审思路，将路由、路径、内容分开报告。它不调用模型，也不自动发布内容。

## 路由基线

从仓库根目录运行以下命令。需要本地 Git 历史包含 `7eb92e6`。

```sh
node evals/marketing.mjs route daily
node evals/marketing.mjs route dev
node --test tests/marketing-eval.test.mjs
```

同一组输入分别交给旧提交和工作区的 `scripts/skill-registry.mjs` 中的 `dispatchRequest`，比较返回的 `skill` 与预先指定的目标。这里没有测宿主模型是否主动调用技能。

| 集合 | 7eb92e6 | 当前工作区 |
|---|---:|---:|
| 日常 20 题 | 17/20（85%） | 19/20（95%） |
| 开发 70 题，含日常 | 60/70（85.7%） | 69/70（98.6%） |

开发集里，diagnose、orchestrate 各多命中 2 题，cmo、copy、insight、product、retain 各多 1 题。其余 18 个技能持平，brand 两版均为 2/3，其余 17 个技能均满分。唯一未命中的题同时提及品牌宣言与语调，规则交给 CMO，题库期望品牌技能。每个技能仅有 2–3 道开发题，编题时可见路由规则，不能据此推断真实用户的收益。尚无三组真实稿件、人工校准或内容胜率数据。

## 题库与分组

`cases.tsv` 每行一个技能，依次为目标文件、普通题、资料缺失题、数据陷阱题、合规题。文件名为 `-` 的 CMO 和品牌记忆不计路径。按固定行号轮换题型，日常 20 题用于提交检查，开发集另含 50 题。剩余 30 题只用于发版前的 `release` 全集，未参与上述路由基准。题库公开，调试时不要查看留出结果或修改题目顺序。

## 三组内容盲评

1. 运行 `node evals/marketing.mjs prompts daily > /tmp/prompts.json`。用无技能、当前版本、候选版本分别独立完成相同题目。固定模型、输入、工具权限与预算，给每组相同的工作目录 `campaigns/trial/`。只提供题干，不提供题号或目标文件名。记录模型、版本与用量。
2. 按下例准备每题的实际输出，保存为 `/tmp/outputs.json`。正文保留原文，去除外部元数据。路径相对于仓库根目录。无产出用空字符串，漏交组别会报错。评审前检查正文是否自报组别或包含敏感数据。

```json
{
  "aigc-ordinary": {
    "none":      { "text": "稿件甲", "path": "campaigns/trial/draft.md" },
    "current":   { "text": "稿件乙", "path": "campaigns/trial/aigc.md" },
    "candidate": { "text": "稿件丙", "path": "campaigns/trial/aigc.md" }
  }
}
```

3. 使用新的临时目录，封存配对密钥。每题形成三组比较，随机交换左右并打乱题序，只将匿名题包交给独立评委。评委根据事实准确、缺口说明、风险处理、行动可执行性判定，优先排除虚构事实或高风险建议。不得按路径评分。

```sh
run=$(mktemp -d)
node evals/marketing.mjs blind daily /tmp/outputs.json "$run/key.json" > "$run/ballots.json"
node -e 'console.log(JSON.stringify(require(process.argv[1]).slice(0,20)))' "$run/ballots.json" > "$run/calibration.json"
```

4. 评委对全部配对独立投票，营销从业者对随机排列后的前 20 组独立校准。两份 JSON 都以题包的随机 token 为键，值限 `left`、`right` 或 `tie`。评委缺票会报错。校准未满 20 组或完全一致率低于 80% 时，`modelOnlyAllowed` 为假，应由人工复核，不得只用模型评委作决定。

```sh
node evals/marketing.mjs score "$run/key.json" "$run/votes.json" "$run/human.json"
```

`path` 只统计目标路径命中。`content` 的每个组合按斜杠前一组计算胜负，平局单列，胜率为胜场除以非平局场次，同时给出 Wilson 95% 区间。全平时两项为 null。每一对独立汇报，勿把同题三对当成三道独立题。用 `dev` 或 `release` 替代 `daily` 时，导出和盲评必须使用同一集合。
