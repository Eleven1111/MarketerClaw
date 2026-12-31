const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const ts = require("typescript");

const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/lib/codex-app-server.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Feed the adapter real JSONL framing without requiring a Codex installation or credentials.
function start(stage = 3) {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
  child.stdin.on("finish", () => child.emit("close", 0));
  const sent = [], chunks = [], adapter = {};
  child.stdin.on("data", line => sent.push(JSON.parse(line)));
  Function("exports", "require", js)(adapter, id => id === "node:child_process" ? { spawn: () => child } : require(id));
  const controller = new AbortController();
  const result = adapter.runCodexAppServer({
    command: "codex", cwd: "/workspace", model: "test-model", prompt: "测试需求",
    signal: controller.signal, onText: text => chunks.push(text),
  });
  function write(event) {
    const bytes = Buffer.from(JSON.stringify(event) + "\r\n");
    for (const byte of bytes) child.stdout.write(Buffer.from([byte]));
  }
  const event = (method, fields) => write({ method, params: { threadId: "t", turnId: "u", ...fields } });
  const item = (action, phase, text = "", id = "a") =>
    event("item/" + action, { item: { type: "agentMessage", id, phase, text } });
  const delta = (delta, fields) => event("item/agentMessage/delta", { itemId: "a", delta, ...fields });
  const end = (status = "completed") => event("turn/completed", { turn: { id: "u", status } });
  const run = { child, sent, chunks, controller, result, event, item, delta, end, write };
  if (!stage) return run;
  write({ id: 1, result: {} });
  if (stage === 1) return run;
  write({ id: 2, result: { thread: { id: "t" } } });
  if (stage === 2) return run;
  write({ id: 3, result: { turn: { id: "u" } } });
  assert.deepEqual(sent.map(x => x.method), ["initialize", "initialized", "thread/start", "turn/start"]);
  assert.equal(sent[2].params.model, "test-model");
  assert.equal(sent[2].params.sandbox, "read-only");
  assert.equal(sent[3].params.input[0].text, "测试需求");
  return run;
}

test("only this turn's draft is streamed; completed text only adds missing suffix", async () => {
  const { event, item, delta, chunks, end, result } = start();
  item("started", "commentary");
  delta("进度");
  item("completed", "commentary", "进度");
  event("error", { willRetry: true });
  event("item/completed", { item: { type: "commandExecution", text: "工具输出" } });
  item("started", "final_answer");
  delta("其他线程", { threadId: "x" });
  delta("其他轮次", { turnId: "x" });
  delta("其他消息", { itemId: "x" });
  delta("正文🍵");
  assert.deepEqual(chunks, ["正文🍵"]);
  item("completed", "final_answer", "正文🍵。");
  end();
  assert.equal(await result, "正文🍵。");
  assert.equal(chunks.join(""), "正文🍵。");
});

test("unphased legacy messages and a partial followed by a final answer", async () => {
  const { item, end, result, chunks } = start();
  item("completed", "partial_answer", "第一节", "one");
  item("completed", undefined, "第二节", "two");
  end();
  assert.equal(await result, "第一节\n\n第二节");
  assert.equal(chunks.join(""), "第一节\n\n第二节");
});

test("abort sends interrupt once, preserving previous chunks and rejecting late completion", async () => {
  const { item, delta, end, controller, sent, chunks, result } = start();
  item("started", "final_answer");
  delta("已有正文");
  controller.abort();
  delta("迟到");
  end();
  await assert.rejects(result, { name: "AbortError" });
  assert.equal(sent[4].method, "turn/interrupt");
  assert.deepEqual(sent[4].params, { threadId: "t", turnId: "u" });
  assert.deepEqual(chunks, ["已有正文"]);
});

test("incomplete, interrupted, malformed and conflicting streams never succeed or fall back", async () => {
  for (const stop of [
    r => r.end("interrupted"), r => r.end("failed"), r => r.end(),
    r => r.item("completed", "final_answer", "不同正文"),
    r => { r.item("completed", "partial_answer", "半截"); r.end(); },
    r => r.child.stdout.write("broken JSON\n"),
    r => r.event("error", { willRetry: false, error: { message: "Bearer private-value" } }),
  ]) {
    const r = start();
    r.item("started", "final_answer");
    r.delta("半截");
    stop(r);
    r.end();
    await assert.rejects(r.result, e => !e.message.includes("private-value"));
    assert.equal(r.chunks.join(""), "半截");
  }
});

test("replayed completion does not append the same message twice", async () => {
  const { item, end, chunks, result } = start();
  item("completed", "final_answer", "正文");
  item("completed", "final_answer", "正文");
  end();
  assert.equal(await result, "正文");
  assert.equal(chunks.join(""), "正文");
});

test("a closed stdout fails without waiting for the process to exit", async () => {
  const { child, result } = start();
  child.stdout.end();
  await assert.rejects(result, /连接中断/);
});

test("cancel between turn/start and its response interrupts the late turn once", async () => {
  const r = start(2);
  r.controller.abort();
  r.write({ id: 3, result: { turn: { id: "u" } } });
  r.event("turn/started", { turn: { id: "u" } });
  r.item("started", "final_answer");
  r.delta("迟到");
  r.end("interrupted");
  await assert.rejects(r.result, { name: "AbortError" });
  assert.deepEqual(r.sent.slice(4).map(m => m.method), ["turn/interrupt"]);
  assert.deepEqual(r.chunks, []);
});

test("cancel during thread setup never submits a turn", async () => {
  const r = start(1);
  r.controller.abort();
  r.write({ id: 2, result: { thread: { id: "t" } } });
  await assert.rejects(r.result, { name: "AbortError" });
  assert.ok(!r.sent.some(m => m.method === "turn/start"));
});

test("startup transport failures and malformed replies are not legacy CLI detection", async () => {
  for (const fail of [
    r => r.child.emit("error", new Error("spawn EACCES")),
    r => r.child.emit("close", 1),
    r => r.write({ id: 2, result: {} }),
  ]) {
    const r = start(1);
    fail(r);
    await assert.rejects(r.result);
  }
});

test("losing the response to a submitted turn never permits a second attempt", async () => {
  const r = start(2);
  r.write({ id: 2, result: { thread: { id: "t" } } });
  r.child.stdout.end();
  await assert.rejects(r.result, /连接中断/);
  assert.equal(r.sent.filter(m => m.method === "turn/start").length, 1);
});

test("a second initialize reply cannot create a duplicate thread", async () => {
  const r = start(1);
  r.write({ id: 1, result: {} });
  r.controller.abort();
  await assert.rejects(r.result, { name: "AbortError" });
  assert.equal(r.sent.filter(m => m.method === "thread/start").length, 1);
});

test("a replayed response cannot replace a running turn or lose its output", async () => {
  const r = start();
  r.write({ id: 3, result: { turn: { id: "other" } } });
  r.item("completed", "final_answer", "正文");
  r.end();
  r.child.stdout.end();
  assert.equal(await r.result, "正文");
});

test("turn/start acknowledgement has its own deadline and cannot trigger exec", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const r = start(2);
  t.mock.timers.tick(16_000);
  r.child.emit("close", 0);
  await assert.rejects(r.result, /超时/);
});

test("a wrapper exiting during cancellation does not leave its worker alive", {
  skip: process.platform === "win32", timeout: 10_000,
}, async t => {
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "mc-process-"));
  const command = path.join(dir, "codex");
  const pidFile = path.join(dir, "pid");
  const delay = require("node:timers/promises").setTimeout;
  const adapter = {};
  Function("exports", "require", js)(adapter, require);
  fs.writeFileSync(command, `#!${process.execPath}
    const fs = require("node:fs");
    const worker = require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(()=>{}, 15000)"], {stdio: "ignore"});
    worker.unref();
    fs.writeFileSync("pid", String(worker.pid));
    require("node:readline").createInterface({input:process.stdin}).on("line", line => {
      const {id, method} = JSON.parse(line);
      if (method === "turn/interrupt") process.exit(0);
      if (id) console.log(JSON.stringify({ id, result: { thread: {id:"t"}, turn: {id:"u"} } }));
      if (method === "turn/start") fs.writeFileSync("ready", "1");
    });
  `, {mode: 0o700});
  const controller = new AbortController();
  const result = adapter.runCodexAppServer({command, cwd: dir, signal: controller.signal,
    prompt: "test", model: "", onText() {}});
  const cancelled = assert.rejects(result, {name: "AbortError"});
  function alive() {
    if (!fs.existsSync(pidFile)) return false;
    const pid = Number(fs.readFileSync(pidFile, "utf8"));
    if (!Number.isSafeInteger(pid) || pid < 2) return false;
    try { process.kill(pid, 0); return pid; } catch { return false; }
  }
  t.after(() => {
    controller.abort();
    const pid = alive();
    if (pid) process.kill(pid, "SIGKILL");
    fs.rmSync(dir, {recursive:true, force:true});
  });
  for (let i=0; i<150 && !fs.existsSync(path.join(dir, "ready")); i++) await delay(20);
  assert.ok(fs.existsSync(path.join(dir, "ready")) && alive());
  controller.abort();
  await cancelled;
  for (let i=0; i<120 && alive(); i++) await delay(25);
  assert.equal(alive(), false);
});

test("turn/started arriving before the RPC response protects early text and permits interrupt", async () => {
  const r = start(2);
  r.event("turn/started", { turn: { id: "u" } });
  r.item("started", "final_answer");
  r.delta("先到的正文");
  r.controller.abort();
  r.end("interrupted");
  await assert.rejects(r.result, { name: "AbortError" });
  assert.deepEqual(r.chunks, ["先到的正文"]);
  assert.equal(r.sent.filter(m => m.method === "turn/interrupt").length, 1);
});

test("legacy fallback requires an unsupported CLI diagnostic before handshake", async () => {
  for (const [stage, code, message] of [
    [0, 2, "invalid config"], [0, 1, "unrecognized subcommand 'app-server'"],
    [2, 2, "unrecognized subcommand 'app-server'"],
  ]) {
    const r = start(stage);
    r.child.stderr.write(message);
    r.child.emit("close", code);
    await assert.rejects(r.result);
  }
  const r = start(0);
  r.child.stderr.write("error: unexpected argument '--listen' found");
  r.child.emit("close", 2);
  assert.equal(await r.result, null);
});

test("cancellation cannot be converted to legacy fallback by a late unsupported exit", async () => {
  const r = start(0);
  r.controller.abort();
  r.child.stderr.write("error: unrecognized subcommand 'app-server'");
  r.child.emit("close", 2);
  await assert.rejects(r.result, { name: "AbortError" });
  assert.deepEqual(r.sent.map(m => m.method), ["initialize"]);
});

test("even without an acknowledgement, cancellation settles within two seconds", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const stage of [2, 3]) {
    const r = start(stage);
    r.controller.abort();
    t.mock.timers.tick(2000);
    assert.ok(r.child.stdin.writableEnded);
    await assert.rejects(r.result, { name: "AbortError" });
    assert.equal(r.sent.filter(m => m.method === "turn/start").length, 1);
  }
});
