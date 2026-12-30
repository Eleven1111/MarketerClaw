// Run with node tests/task-save.cjs. Exercise the client against an in-memory campaign.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { test } = require("node:test");

function load(file, fetch, imports = {}) {
  const filename = path.resolve(__dirname, "../src", file);
  const js = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  Function("exports", "require", "fetch", js)(exports, id => imports[id] ?? require(id), fetch);
  return exports;
}

const types = load("lib/types.ts");
const title = load("lib/campaign-title.ts");
const task = { id: crypto.randomUUID(), scenario: "custom", topic: "测试", prompt: "需求", output: "生成结果" };

function setup(failOnce = false) {
  const campaigns = new Map();
  const writes = [];
  async function fetch(url, options = {}) {
    const body = options.body && JSON.parse(options.body);
    if (options.method === "POST") {
      assert.equal(url, "/api/campaigns");
      assert.ok(!campaigns.has(body.slug));
      const campaign = { slug: body.slug, researchLevel: body.researchLevel, files: [{ path: "brief.md" }] };
      campaigns.set(body.slug, campaign);
      return Response.json(campaign, { status: 201 });
    }
    const campaign = campaigns.get(url.split("/").at(-1));
    if (!campaign) return Response.json({}, { status: 404 });
    if (options.method === "PUT") {
      writes.push(body);
      if (failOnce) {
        failOnce = false;
        return Response.json({}, { status: 500 });
      }
      campaign.files.push({ path: ".drafts/" + body.file });
    }
    return Response.json(campaign);
  }
  const { saveCampaign } = load("components/layout/task-center.tsx", fetch, {
    "@/lib/copy-variants": load("lib/copy-variants.ts"),
    "@/lib/types": types, "@/lib/campaign-title": title, "@/lib/utils": {},
    "react-markdown": {}, "remark-gfm": {},
  });
  return { saveCampaign, campaigns, writes };
}

test("draft file and navigation agree with the workflow without replacing the brief", async () => {
  for (const [input, step, file] of [
    [{ skillId: "mc-livestream" }, "livestream", "livestream.md"],
    [{ skillId: "mc-retain" }, "retain", "retain.md"],
    [{ skillId: "mc-kol" }, "kol", "kol.md"],
    [{ skillId: "mc-dtc" }, "dtc", "dtc.md"],
    [{ skillId: "mc-seo" }, "seo", "seo.md"],
    [{ skillId: "mc-research" }, "research", "research.md"],
    [{ skillId: "mc-cmo" }, "strategy", "strategy.md"],
    [{ skillId: "mc-orchestrate" }, "strategy", "strategy.md"],
    [{ skillId: "mc-content" }, "content", "content/draft.md"],
    [{ scenario: "copy", platform: "小红书" }, "content", "content/小红书.md"],
    [{ scenario: "copy" }, "copy", "copy.md"],
    [{ scenario: "poster" }, "poster", "poster.html"],
  ]) {
    const { saveCampaign, campaigns, writes } = setup();
    const href = await saveCampaign({ ...task, ...input });
    assert.equal(href, "/campaigns/" + [...campaigns.keys()][0] + "?step=" + step);
    assert.deepEqual(writes, [{ file, content: task.output, draft: true }]);
  }
});

test("retry resumes the same campaign and reopening preserves edits", async () => {
  const { saveCampaign, campaigns, writes } = setup(true);
  await assert.rejects(saveCampaign(task), /草稿/);
  const href = await saveCampaign(task);
  assert.equal(await saveCampaign(task), href);
  assert.equal(campaigns.size, 1);
  assert.equal(writes.length, 2);
  [...campaigns.values()][0].files[1].path = "strategy.md";
  assert.equal(await saveCampaign(task), href);
  assert.equal(writes.length, 2);
});

test("guided goals preserve user input and save to their own workflow step", async () => {
  const { goalGuides, goalPrompt } = load("components/dashboard/goal-guides.ts");
  for (const [id, guide] of Object.entries(goalGuides)) {
    const step = types.WORKFLOW_STEPS.find(s => s.id === guide.step);
    assert.ok(step, id);
    const prompt = goalPrompt(id, "自定义需求");
    assert.ok(prompt.includes("自定义需求") && prompt.includes(guide.outcome));
    assert.ok(!prompt.includes(guide.example));
    const { saveCampaign, writes } = setup();
    const href = await saveCampaign({ ...task, skillId: step.skill, prompt });
    assert.ok(href.endsWith("?step=" + step.id), id);
    assert.equal(writes[0].file, step.id === "content" ? "content/draft.md" : step.file);
  }
});

test("三版分开保存，重写仅参考选中的稿件，保留需求和反馈", async () => {
  const { copyPrompt, parseCopies } = load("lib/copy-variants.ts");
  const base = "为咖啡店写开业邀请";
  const headings = copyPrompt(base).split("\n").filter(line => line.startsWith("## 方案"));
  const bodies = ["上班路上，来喝一杯。", "首杯半价，限开业当天。", "今天你想喝点什么？"];
  const output = headings.map((h,i)=>h+"\n"+bodies[i]).join("\n");
  const versions = parseCopies(output);
  assert.deepEqual(versions.map(v=>v.text), bodies);
  assert.deepEqual(parseCopies(output.replace(bodies[2], bodies[1])), []);
  assert.deepEqual(parseCopies(output.split(headings[2])[0]), []);
  const prompt = copyPrompt(base, versions[1].text, "更口语化");
  for (const text of [base, bodies[1], "更口语化"]) assert.ok(prompt.includes(text));
  assert.ok(!prompt.includes(bodies[0]) && !prompt.includes(bodies[2]));
  const {saveCampaign, campaigns, writes} = setup();
  for (const i of [1, 2, 1]) await saveCampaign({...task,scenario:"copy",output:versions[i].text}, i);
  assert.equal(campaigns.size, 2);
  assert.deepEqual(writes.map(w=>w.content), [bodies[1], bodies[2]]);
});

test("workbench specialty accompanies the draft but generic saves omit it", async () => {
  for (const [skillId, mode] of [["mc-dtc", "landing"], ["mc-seo", "alternatives"], ["mc-aigc", "video-research"]]) {
    const { saveCampaign, writes } = setup();
    await saveCampaign({ ...task, skillId, mode });
    assert.equal(writes[0].mode, mode);
  }
});

test("research tasks preserve the selected level in the project and on research drafts only", async () => {
  for (const skillId of ["mc-research", "mc-cmo", "mc-selection"]) {
    const { saveCampaign, campaigns, writes } = setup();
    await saveCampaign({ ...task, skillId, researchLevel: "deep" });
    assert.equal([...campaigns.values()][0].researchLevel, "deep");
    assert.equal(writes[0].researchLevel, skillId === "mc-research" ? "deep" : undefined);
    assert.equal(writes[0].mode, undefined);
  }
});
