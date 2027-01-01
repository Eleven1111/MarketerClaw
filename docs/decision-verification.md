# 从试投到复盘

在营销工作区运行命令。示例假设当前目录有 `scripts/`，全局安装时改用实际脚本路径。所有数字均为演示值。先核对币种、退款、观察期和去重口径。

## 先看新增订单能不能覆盖成本

```bash
node scripts/paid-media.mjs --price 200 --contribution 80 --profit 20 \
  --spend 1000 --orders 20 --next-spend 1500 --next-orders 24 \
  --zero-visitors 300 --audience 1000 --holdout 0.2
```

净售价 200，扣除非广告可变成本后剩 80，计划每单留 20。可承受获客成本为 60，保本净收入 ROAS 为 2.5。加预算后每个新增订单花了 125，多花 500 只带来 320 的贡献，先退回原档。三倍上限是试投参考，不能代替预算授权。

后三组参数彼此独立。零成交情景要求固定观察点和独立访客，300 人零成交的转化率单侧 95% 上限约为 0.994%。留出情景只计算人数，1,000 人中留出 200 人，实际随机分配由执行系统完成。

## 事前登记与到期回填

首版只处理分子不大于分母的比例指标。每个品牌使用独立工作区。记录位于 `.marketerclaw/outcomes/`，可用 `MC_WORKSPACE` 指定工作区。输入文件路径相对命令运行目录。计划和结果分开存储，同一 ID 不覆盖。请保管原始凭据，工具只留记录及文件摘要，不能防止手工修改本地文件。

1. 将以下示例保存为 `plan.json`，换成实际决策和未来的 UTC 截止日期。ID 只用小写字母、数字、连字符和下划线，须以字母或数字开头。无对照时省略 `holdout`。

```json
{
  "id": "refill-01",
  "decision": "将补货提醒从第 25 天移至第 32 天",
  "metric": "60 天复购率",
  "definition": "入组后 60 天有净支付复购的客户数除以全部入组客户数",
  "baseline": 0.18,
  "prediction": [0.19, 0.22],
  "holdout": "按客户随机留出 20% 维持第 25 天提醒",
  "observe_until": "2027-03-31",
  "stop_if": "退订率超过 1%"
}
```

```bash
node scripts/outcome.mjs record plan.json
```

2. 截止日完整结束以后，用订单系统导出已去重、结清退款的汇总 `rates.csv`。有广告回传时先用 `reconcile-orders.mjs` 对账。表头固定，每组一行，未设对照时仅留 test 行。另备一份脱敏执行凭据，例如发送平台的回执。止损条件由执行人监控。

```csv
id,metric,observe_until,group,successes,total
refill-01,60 天复购率,2027-03-31,test,160,800
refill-01,60 天复购率,2027-03-31,control,36,200
```

```bash
node scripts/outcome.mjs resolve refill-01 rates.csv receipt.txt
node scripts/outcome.mjs calibrate
```

3. 例中实际值 20%，比对照高 2 个百分点，较预测中点低 0.5 个百分点。按指标和口径分组汇总时，`mean_error` 是实际值减预测中点的平均数，`coverage` 是落在预测区间内的记录占比，`coverage_ci95` 是按独立决策估算的 Wilson 区间。样本少或人群重叠时勿据此修改预算。未设对照只报相关。有对照仍需核验随机化、串组、分流与样本计划，才能讨论因果。

## 本轮变更与兼容性

| 环节 | 以前 | 现在 |
|---|---|---|
| RFM | 退款刷新购买日期并增加频次 | 负金额抵扣顾客消费额，零金额不计购买，净额非正单列。缺少订单关联时不反推退款对应哪次购买 |
| 单位经济 | 默认退货可重售、手续费全退 | 可另填每次退货运费、报废比例及支付手续费不退比例。旧字段 `break_even_roas` 用退货前售价，`net_break_even_roas` 用退货后收入 |
| 电商 CLV | 首单毛利摊到全年 | 单笔贡献估算覆盖获客成本时记 0 月，年服务成本按订单均摊。并列杠杆一起展示。实际回款日期仍需核对 |
| 补货 | 85% 后持续推迟 | 75%–120% 进入候选窗，超期转召回复核。仍检查同意、客诉和频控 |
| 异常与实验 | 全部日期混合比较，未核对样本计划 | 周期明显时选 `--seasonal-period 7`。等分实验指定 `--planned-n-per-group`，任组未达计划不判胜。未给计划时保留原计算并提示风险 |
| 交付 | 成功卡容易被理解为审核通过 | 分列结构、宣称和证据。新提示默认不阻断，严格检查仍会因警告退出。设 `MC_DELIVERY_SCREENING=0` 可关闭新增提示 |
| 工作台 | 无结论可能显示通过 | 未识别结论单列。API 草稿按任务补充参考资料，默认不附品牌记忆，缺计算结果时要求列出缺口 |

证据引用示例为 `[实测·sales.csv#sha256:摘要]`，将摘要换成同目录普通文件的 64 位 SHA-256 十六进制值。每次最多核对 64 个文件、共 32 MiB。匹配只说明文件内容一致，不能证明数字真实。远程链接不自动获取，风险提示不替代人工审核。

## 本轮平台核对

- 商品目录收录、商户自有结账与合作方嵌入式结账分别判断。[OpenAI 商品搜索说明](https://help.openai.com/en/articles/11128490-shopping-with-chatgpt-search) · [结账接入说明](https://developers.openai.com/plugins/build/monetization)
- 需要 Omni Reference 时显式选择支持该参数的 V7，其他版本查兼容表。[Midjourney 版本表](https://docs.midjourney.com/hc/en-us/articles/32199405667853-Version) · [Omni Reference](https://docs.midjourney.com/hc/en-us/articles/36285124473997-Omni-Reference)

以上只核对相关条目，未刷新整表核验日期。路由及内容评测方法见[离线评测](../evals/README.md)。
