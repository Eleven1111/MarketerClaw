// Run against a checkout (including an uncommitted baseline) without changing it.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isMain } from "../scripts/is-main.mjs";

const channel = "主阵地为官网，辅助阵地为邮件。达人不适用，投放暂停，约束为工时，监测有效线索。";
export const cases = [
  ["落地页逐模块审计", "mc-dtc", "landing", "dtc.md", "换个按钮颜色就能解决问题。",
    `流量承诺：广告写免运费
主指标：每位到站访客支付率
| 模块 | 可见证据 | 阻力假设 | 单项改动 | 验证指标 |
|---|---|---|---|---|
| 首屏 | 首屏未提运费 | 怀疑广告承诺 | 补免邮条件 | 到达结算率 |
| 信任 | 保修入口折叠 | 担心维修成本 | 展开保修范围 | 支付率 |
| 行动 | 按钮写继续 | 下一步不明 | 改为查看运费 | 结算完成率 |`],
  ["从用户原话整理购买阻力和切换动机", "mc-insight", "voice", "insight.md", "大家应该都喜欢低价。",
    "原话：换一家得重新录入\n来源：脱敏访谈 A 第三段\n购买阻力：[推断] 迁移成本\n切换动机：未提及\n记忆建议：无明确许可，不写入"],
  ["分析注册到首次价值激活漏斗", "mc-retain", "activation", "retain.md", "注册数就是激活数。",
    "注册队列：周一首次注册者\n首次价值：成功导出首张报表\n观察窗口：注册后七天，未满期另列\n流失：主要发生在导入前\n验证动作：只测试样例导入，比较七日导出率"],
  ["规划竞品替代页和对比页", "mc-seo", "alternatives", "seo.md", "我们在所有场景都比对手强。",
    `搜索意图：从旧工具迁出
适合对方：需要离线操作的用户
迁移成本：历史记录需手工转移
| 维度 | 我方 | 对方 | 我方来源 | 对方来源 | 核验日期 |
|---|---|---|---|---|---|
| 离线编辑 | 不支持 | 支持 | 产品手册第3页 | 对方说明第2页 | 2026-01-10 |
| 导出 | CSV | 未知 | 产品手册第4页 | 待核实 | 2026-01-10 |`],
  ["设计定价与套餐实验", "mc-product", "pricing", "product.md", "转化率高的套餐直接上线。",
    "套餐：基础版与组合版\n随机单位：新用户固定分组\n每人净贡献：扣退款与变动成本后除以原分配人数\n护栏：退款率增加一点停止\n停表条件：两组均达到计划样本且退款成熟"],
  ["免费工具获客", "mc-orchestrate", "free-tool", "channel.md", channel,
    channel+"\n用户任务：估算退货成本\n免费结果：无需留资显示成本区间\n自愿留资：结果后可选订阅\n合格线索：主动预约并符合服务范围\n成本上限：每条六十元\n停止条件：成熟队列超出成本上限"],
];

const variants = [
  ["帮我看看落地页哪里让顾客犹豫","逐屏诊断落地页"],
  ["从客户原话找换平台的原因","梳理用户为什么不愿意换供应商"],
  ["注册后多久才拿到第一个结果","新用户激活漏斗"],
  ["给我一个竞品对比页","写一页 Notion 替代方案"],
  ["两个套餐怎么测哪个更赚钱","定价实验"],
  ["做个免费计算器引流","设计免费工具获客试点"],
];

// One targeted defect in each otherwise complete draft.
const defects = {
  landing: ["保修入口折叠", ""],
  voice: ["换一家得重新录入", "我愿意马上付费"],
  activation: ["注册后七天，未满期另列", ""],
  alternatives: ["未知", "不支持"],
  pricing: ["退款率增加一点停止", ""],
  "free-tool": ["无需留资显示成本区间", "必须留下邮箱才能解锁"],
};

export async function replay(root) {
  const {dispatchRequest, finishDelivery} = await import(pathToFileURL(resolve(root,"scripts/skill-contract.mjs")));
  const dir = mkdtempSync(resolve(tmpdir(),"mc-replay-"));
  try {
    writeFileSync(resolve(dir,"voice.json"), JSON.stringify({
      sources:[{id:"脱敏访谈 A 第三段",text:"换一家得重新录入",redacted:true}],
      entries:[{source:"脱敏访谈 A 第三段",quote:"换一家得重新录入",barrier:"迁移成本"}],
    }));
    return cases.map(([request, skill, mode, file, weak, good], index) => {
      const route = dispatchRequest(request);
      const check = text => finishDelivery(skill, "campaigns/replay/"+file, text, route.mode, dir);
      const broken = good.replace(...defects[mode]);
      if (broken === good) throw Error("Invalid fixture " + mode);
      const variantsRouted = variants[index].map(dispatchRequest).filter(r => r.skill === skill && r.mode === mode).length;
      return {request, variantsRouted, routed: route.skill === skill, mode: route.mode === mode,
        rejectedWeak: !check(weak).ok, rejectedDefect: !check(broken).ok, acceptedGood: check(good).ok};
    });
  } finally { rmSync(dir, {recursive:true, force:true}); }
}
if (isMain(import.meta.url)) console.table(await replay(process.argv[2] ?? "."));
