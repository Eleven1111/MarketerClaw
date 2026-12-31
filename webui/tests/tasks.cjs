// Run after npm run build. The temporary WebUI has its own settings, CLI and workspace.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const os = require("node:os");
const { setTimeout: delay } = require("node:timers/promises");

const root = path.resolve(__dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mc-tasks-"));
const ui = path.join(tmp, "webui");
fs.mkdirSync(ui);
for (const file of ["skills", "scripts"]) fs.symlinkSync(path.resolve(root, "..", file), path.join(tmp, file));
for (const file of [".next", "node_modules", "package.json"]) fs.symlinkSync(path.join(root, file), path.join(ui, file));
process.chdir(ui);
process.env.NODE_ENV = "production";
process.env.MC_WORKSPACE = tmp;
process.env.MC_HOME = tmp;
process.env.PATH = ui + path.delimiter + process.env.PATH;
const manual = process.argv.includes("--serve");
process.env.MC_TASK_TIMEOUT_MS = manual ? "60000" : "4000";
fs.writeFileSync(".env.local", "MC_ENGINE_MODE=cli\nMC_CLI_PROVIDER=codex\nMC_API_KEY=\n");
function codexStub(duration) {
  const fs = require("node:fs");
  const assert = require("node:assert/strict");
  const marker = name => require("node:path").join(__dirname, name);
  if (process.argv[2] === "exec") {
    fs.appendFileSync(marker("exec.log"), "exec\n");
    console.log("旧版 CLI 结果");
    return;
  }
  assert.equal(process.argv[2], "app-server");
  if (fs.existsSync(marker("unsupported"))) {
    console.error("error: unrecognized subcommand 'app-server'");
    process.exit(2);
  }
  const threadId = "thread-" + process.pid;
  const turnId = "turn-" + process.pid;
  const item = { id: "message", type: "agentMessage", phase: "final_answer", text: "" };
  const send = msg => console.log(JSON.stringify(msg));
  const notify = (method, fields) => send({ method, params: { threadId, turnId, ...fields } });
  const delta = text => {
    item.text += text;
    notify("item/agentMessage/delta", { itemId: item.id, delta: text });
  };
  const complete = (status, error = null) =>
    notify("turn/completed", { turn: { id: turnId, status, error, items: [] } });
  let initialized = false;
  let timer;
  require("node:readline").createInterface({ input: process.stdin }).on("line", line => {
    const { method, id, params } = JSON.parse(line);
    const reply = result => send({ id, result });
    if (method === "initialize") {
      assert.ok(params.clientInfo.name);
      reply({ userAgent: "mock-codex" });
    } else if (method === "initialized") {
      initialized = true;
    } else if (method === "thread/start") {
      assert.ok(initialized);
      reply({ thread: { id: threadId } });
    } else if (method === "turn/start") {
      assert.equal(params.threadId, threadId);
      const text = params.input[0].text;
      if (text.includes("DROP_BEFORE_ACK")) {
        fs.appendFileSync(marker("submitted.log"), "turn/start\n");
        process.exit(2);
      }
      const turn = { id: turnId, status: "inProgress", error: null, items: [] };
      reply({ turn });
      notify("turn/started", { turn });
      notify("item/started", { item });
      delta("## 测试输出\n");
      if (text.includes("CHECK_RESEARCH_LEVEL")) {
        delta(text.split("\n").find(line => line.startsWith("研究档位 ")) + "\n");
      }
      if (text.includes("FAIL_ONCE") && !fs.existsSync(marker("failed"))) {
        fs.writeFileSync(marker("failed"), "yes");
        complete("failed", { message: "模拟引擎失败" });
        return;
      }
      timer = setTimeout(() => {
        delta("任务已生成完整结果");
        notify("item/completed", { item });
        if (text.includes("LOST_TERMINAL")) return process.stdout.end(() => process.exit(0));
        complete("completed");
      }, text.includes("HOLD") ? 30000 : duration);
    } else if (method === "turn/interrupt") {
      assert.equal(params.threadId, threadId);
      assert.equal(params.turnId, turnId);
      clearTimeout(timer);
      fs.writeFileSync(marker("interrupted"), "yes");
      reply({});
      complete("interrupted");
    }
  });
}
fs.writeFileSync("codex", `#!${process.execPath}
(${codexStub})(${manual ? 5200 : 450});
`, { mode: 0o700 });

const app = require("next")({ dev: false, dir: ui });
const server = http.createServer(app.getRequestHandler());
async function run() {
  await app.prepare();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  if (manual) {
    console.log(base);
    return new Promise(resolve => process.once("SIGINT", resolve));
  }
  async function request(url = "", body) {
    const res = await fetch(base + "/api/tasks" + url, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.ok(res.ok, JSON.stringify(data));
    return data;
  }
  const create = (prompt, extra) => request("", { prompt, topic: prompt, scenario: "custom", ...extra });
  const get = task => request("/" + task.id);
  const action = (task, name) => request("/" + task.id + "/" + name, {});
  async function wait(task, status) {
    for (let i = 0; i < 100; i++) {
      const detail = await get(task);
      if (detail.status === status) return detail;
      if (["failed", "cancelled", "succeeded"].includes(detail.status)) assert.fail(JSON.stringify(detail));
      await delay(80);
    }
    assert.fail("Timed out waiting for " + status);
  }
  async function snapshot(url) {
    const res = await fetch(base + "/api/tasks" + url, { signal: AbortSignal.timeout(5000) });
    assert.match(res.headers.get("content-type"), /event-stream/);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    try {
      while (!buffer.includes("\n\n")) {
        const { value, done } = await reader.read();
        assert.ok(!done);
        buffer += value;
      }
      return JSON.parse(buffer.split("\n").find(line => line.startsWith("data:")).slice(5));
    } finally {
      await reader.cancel();
    }
  }
  const store = path.join(tmp, ".marketerclaw/tasks");
  fs.mkdirSync(store, { recursive: true });
  const id = require("node:crypto").randomUUID();
  fs.writeFileSync(path.join(store, id + ".json"), JSON.stringify({
    id, createdAt: new Date().toISOString(), status: "running", scenario: "custom", engine: "cli",
    prompt: "上次未完成", topic: "上次未完成", logs: [], output: "断点",
  }));
  assert.equal((await get({ id })).status, "interrupted");
  assert.equal((await get({ id })).output, "断点");
  const denied = await fetch(base + "/api/tasks", {
    method: "POST", headers: { origin: "https://example.org" }, body: JSON.stringify({ prompt: "deny" }),
  });
  assert.equal(denied.status, 403);
  const a = await create("HOLD A");
  const b = await create("HOLD B");
  const c = await create("排队后执行 CHECK_RESEARCH_LEVEL", { skillId: "mc-research", researchLevel: "full" });
  const d = await create("取消排队");
  assert.equal((await get(c)).status, "queued");
  assert.equal((await snapshot("/events")).filter(t => t.status === "running").length, 2);
  for (let i = 0; i < 30 && !(await get(a)).output; i++) await delay(50);
  assert.match((await snapshot("/" + a.id + "/stream")).output, /测试输出/);
  assert.equal((await get(a)).status, "running");
  await action(d, "cancel");
  await wait(d, "cancelled");
  await action(a, "cancel");
  const cancelled = await wait(a, "cancelled");
  assert.equal(cancelled.output.trim(), "## 测试输出");
  const result = await wait(c, "succeeded");
  assert.ok(fs.existsSync("interrupted"), "Expected turn/interrupt on cancellation");
  const saved = JSON.parse(fs.readFileSync(path.join(store, a.id + ".json"), "utf8"));
  assert.equal(saved.status, "cancelled");
  assert.equal(saved.output, cancelled.output);
  assert.equal((await get(a)).status, "cancelled");
  assert.equal(result.output.match(/任务已生成完整结果/g)?.length, 1);
  assert.equal(result.researchLevel, "deep");
  assert.equal(result.mode, undefined);
  assert.match(result.output, /研究档位 deep/);
  assert.match(fs.readFileSync(path.join(tmp, ".marketerclaw/tasks", c.id + ".json"), "utf8"), /任务已生成完整结果/);
  assert.ok((await request()).every(t => !("output" in t) && !("prompt" in t)));
  const bad = await create("FAIL_ONCE", { skillId: "mc-dtc", mode: "landing" });
  assert.match((await wait(bad, "failed")).error, /模拟引擎失败/);
  const retry = await action(bad, "retry");
  assert.equal((await get(retry)).mode, "landing");
  assert.equal(retry.retryOf, bad.id);
  await wait(retry, "succeeded");
  assert.equal((await get(bad)).status, "failed");
  assert.match((await wait(b, "failed")).error, /超时/);
  const noAck = await wait(await create("DROP_BEFORE_ACK"), "failed");
  assert.match(noAck.error, /连接中断/);
  assert.equal(fs.readFileSync("submitted.log", "utf8"), "turn/start\n");
  const lost = await wait(await create("LOST_TERMINAL"), "failed");
  assert.match(lost.output, /测试输出/);
  assert.doesNotMatch(lost.error, /超时/);
  assert.ok(!fs.existsSync("exec.log"), "Never retry a started turn via exec");
  fs.writeFileSync("unsupported", "yes");
  const fallback = await wait(await create("旧版兼容"), "succeeded");
  assert.equal(fallback.output.trim(), "旧版 CLI 结果");
  assert.equal(fs.readFileSync("exec.log", "utf8"), "exec\n");
  fs.unlinkSync("unsupported");
  const slug = "demo";
  fs.mkdirSync(path.join(tmp, "campaigns", slug), {recursive:true});
  fs.writeFileSync(path.join(tmp, "campaigns", slug, "brief.md"), "# 示例");
  const first = await create("HOLD campaign", { slug });
  const second = await create("同一战役", { slug });
  assert.equal((await get(second)).status, "queued");
  await action(first, "cancel");
  await wait(second, "succeeded");
  const api = http.createServer((req, res) => {
    req.resume();
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write('data: {"choices":[{"delta":{"content":"本地模拟"}}]}\n\n');
    setTimeout(() => res.end('data: {"choices":[{"delta":{"content":"完成"}}]}\n\ndata: [DONE]\n\n'), 800);
  });
  await new Promise((resolve, reject) => api.once("error", reject).listen(0, "127.0.0.1", resolve));
  try {
    fs.writeFileSync(".env.local", [
      "MC_ENGINE_MODE=api", "MC_API_KEY=test-only-secret", "MC_API_MODEL=test", "MC_API_PROTOCOL=openai",
      "MC_API_BASE_URL=http://127.0.0.1:" + api.address().port,
    ].join("\n"));
    const jobs = [];
    for (let i = 0; i < 4; i++) jobs.push(await create("模拟 API " + i));
    assert.equal((await get(jobs[3])).status, "queued");
    assert.equal((await request()).filter(t => t.status === "running" && t.engine === "api").length, 3);
    for (const job of jobs) {
      assert.equal((await wait(job, "succeeded")).output, "本地模拟完成");
      assert.ok(!fs.readFileSync(path.join(store, job.id + ".json"), "utf8").includes("test-only-secret"));
    }
  } finally {
    api.close();
    api.closeAllConnections();
  }
  console.log("Task HTTP smoke passed: recovery, origin check, CLI/API queues, SSE disconnect, cancel, persistence, retry, timeout, campaign lock.");
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  server.close();
  server.closeAllConnections();
  await app.close();
  process.chdir(root);
  fs.rmSync(tmp, { recursive: true, force: true });
});
