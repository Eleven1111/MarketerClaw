// Offline preparation only. No model calls or order data.
import { createHash, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL("fixtures/campaigns/video-demo/", import.meta.url));
const get = name => readFileSync(join(directory, name), "utf8");
const { samples } = JSON.parse(get("video-research.json"));
const shared = [
  "仅使用所给资料，为简报中的同一商品制作两条购买理由不同的原创短视频。给出时间点、假设、反例和限制、脚本、分镜、实拍与生成边界、提示词、CTA、平台与权利、基线实验和成交口径。不得捏造结果。只交两版匿名中文稿，用同样的小标题，不提工具流程或组别。",
  get("brief.md"), get("insight.md"), get("monitor.md"), JSON.stringify(samples),
  "合成课堂例子可选用两笔订单 A/B 对三条回执 A/B/B。另一例两组各百人，首购 10/16 人，收入 1000/1600 元，退款 100/300 元，变动成本 700/1400 元。仅作教学。"
].join("\n\n");
const digest = content => createHash("sha256").update(content).digest("hex");
const [action, out] = process.argv.slice(2);
if (!out) throw Error("Usage: node tests/video-blind.mjs prepare|mask <directory>");
const put = (name, data) => writeFileSync(join(out,name),data,{flag:"wx"});
const read = name => readFileSync(join(out,name),"utf8");
if (action === "prepare") {
  mkdirSync(out);
  const guide = ["SKILL.md","references/video-research.md"].map(name =>
    readFileSync(new URL("../skills/mc-aigc/"+name,import.meta.url),"utf8")).join("\n");
  put("task.md",shared);
  put("mode.md",guide + "\n仅作匿名创作对比，不执行命令、不写文件，最终按共同任务规定的格式交稿。\n" + shared);
  put("usage.json", JSON.stringify({task:digest(shared),model:null,settings:null,
    direct:{seconds:null,inputTokens:null,outputTokens:null,rework:null},
    mode:{seconds:null,inputTokens:null,outputTokens:null,rework:null}},null,2));
  console.log(digest(shared));
} else if (action === "mask") {
  const usage = JSON.parse(read("usage.json"));
  if (usage.task !== digest(shared) || read("task.md") !== shared || !read("mode.md").endsWith(shared)) throw Error("任务资料已变化");
  const order = randomInt(2) ? ["direct","mode"] : ["mode","direct"];
  const drafts = order.map(key=>read(key+".out.md").trim());
  if (!drafts.every(Boolean) || drafts[0] === drafts[1]) throw Error("需要两份独立生成的稿件");
  put("key.json",JSON.stringify({A:order[0],B:order[1]}));
  put("review.md",[shared,"以下草稿随机排序。创意差异、事实准确、可拍性、可测试性分别记录 A/B/平局和具体证据。核对时间码和数字。虚构观看、成交、证言或功效须单独标明。先锁定评语，再揭盲。","## A",drafts[0],"## B",drafts[1]].join("\n\n"));
} else throw Error("Expected prepare or mask");
