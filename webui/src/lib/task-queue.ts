import { copyPrompt, parseCopies } from "./copy-variants";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { prepareRun, resolveSkill } from "./agent-runner";
import { campaignDirFor, WORKSPACE_ROOT } from "./campaigns";
import { readRawEngineConfig } from "./settings";
import type { TaskDetail, TaskInput, TaskSummary } from "./task-types";

const directory = path.join(WORKSPACE_ROOT, ".marketerclaw", "tasks");
const now = () => new Date().toISOString();
const positive = (value: string | undefined, fallback: number) =>
  Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : fallback;
const timeout = Math.min(positive(process.env.MC_TASK_TIMEOUT_MS, 1_800_000), 2_147_483_647);
const retention = positive(process.env.MC_TASK_RETENTION_DAYS, 30) * 86_400_000;
const limits = { cli: 2, api: 3 };

function parseInput(input: Partial<TaskInput>): TaskInput {
  if (typeof input?.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 32000)
    throw new Error("请输入 1 到 32000 个字符的任务指令");
  const { scenario = "custom", prompt } = input;
  if (!["custom", "copy", "poster"].includes(scenario)) throw new Error("无效的任务场景");
  for (const field of [input.platform, input.slug, input.file, input.skillId, input.topic]) {
    if (field != null && (typeof field !== "string" || field.includes("\0"))) throw new Error("任务参数格式错误");
  }
  const { slug, file, platform } = input;
  if (slug != null && !campaignDirFor(slug)) throw new Error("无效的战役目录");
  if (file != null && (!slug || /(^|[\\/])\.\.?(?:[\\/]|$)|^\/|\\/.test(file))) throw new Error("无效的目标文件");
  const skillId = input.skillId || (scenario === "copy" ? "mc-content" : scenario === "poster" ? "mc-poster" : undefined);
  const { skill, researchLevel } = resolveSkill({
    prompt, skillId, targetFile: file, mode: input.mode, campaignSlug: slug, researchLevel: input.researchLevel,
  });
  const topic = (input.topic?.trim() || prompt.trim()).slice(0, 100);
  const copyVariants = scenario === "copy" || skill === "mc-copy" || input.copyVariants === true;
  const rewrite = input.rewrite;
  if (rewrite != null && (!copyVariants || typeof rewrite.original !== "string" || !rewrite.original.trim()
    || rewrite.original.length > 32000 || typeof rewrite.feedback !== "string" || rewrite.feedback.length > 500))
    throw new Error("请将原稿控制在 32000 字以内，修改要求控制在 500 字以内。");
  return { prompt, scenario, topic, platform, slug, file, skillId: skill, mode: input.mode, researchLevel, copyVariants,
    rewrite: rewrite ? { original: rewrite.original, feedback: rewrite.feedback } : undefined };
}

function save(task: TaskDetail) {
  const file = path.join(directory, task.id + ".json");
  const temp = file + "." + randomUUID() + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(task), { flag: "wx", mode: 0o600 });
  fs.renameSync(temp, file);
}

function summary({ prompt, rewrite, output, logs, ...rest }: TaskDetail): TaskSummary {
  return rest;
}

class TaskQueue {
  private tasks = new Map<string, TaskDetail>();
  // Pin the selected provider and model while queued. Never serialize credentials.
  private configs = new WeakMap<TaskDetail, ReturnType<typeof readRawEngineConfig>>();
  private active = new Map<string, AbortController>();
  private listeners = new Set<(id: string, outputOnly: boolean) => void>();

  constructor() {
    for (const dir of [path.dirname(directory), directory]) {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 });
      if (!fs.lstatSync(dir).isDirectory()) throw new Error("任务目录不可用");
    }
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !/^[a-f0-9-]{36}\.json$/.test(entry.name)) continue;
      let task: TaskDetail;
      try {
        task = JSON.parse(fs.readFileSync(path.join(directory, entry.name), "utf8"));
        if (task?.id + ".json" !== entry.name || !Array.isArray(task.logs) ||
            typeof task.createdAt !== "string" || typeof task.prompt !== "string") continue;
      } catch {
        continue; // A damaged record must not prevent recovery of other drafts.
      }
      if (task.status === "running" || task.status === "queued") {
        this.finish(task, "interrupted", "服务重启，任务已中断，可重试");
      }
      this.tasks.set(task.id, task);
    }
    this.prune();
  }

  private prune() {
    for (const task of this.tasks.values()) {
      if (task.finishedAt && Date.parse(task.finishedAt) < Date.now() - retention) {
        fs.rmSync(path.join(directory, task.id + ".json"), { force: true });
        this.tasks.delete(task.id);
      }
    }
  }

  subscribe(listener: (id: string, outputOnly: boolean) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private notify(task: TaskDetail, outputOnly = false) {
    task.updatedAt = now();
    for (const listener of this.listeners) listener(task.id, outputOnly);
  }

  list() {
    return Array.from(this.tasks.values(), summary).reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(id: string) {
    return this.tasks.get(id);
  }

  create(input: TaskInput, retryOf?: string) {
    const fields = parseInput(input);
    this.prune();
    const timestamp = now();
    const config = readRawEngineConfig();
    const task: TaskDetail = {
      ...fields, id: randomUUID(), engine: config.settings.mode,
      provider: config.settings.mode === "cli" ? config.settings.cliProvider : config.settings.apiProtocol,
      status: "queued", createdAt: timestamp, updatedAt: timestamp, retryOf,
      output: "", logs: [], message: "等待执行",
    };
    save(task);
    this.configs.set(task, config);
    this.tasks.set(task.id, task);
    this.notify(task);
    setImmediate(() => this.schedule());
    return task;
  }

  cancel(task: TaskDetail) {
    if (task.status !== "queued" && task.status !== "running") return false;
    this.active.get(task.id)?.abort();
    this.finish(task, "cancelled", "已取消");
    this.schedule();
    return true;
  }

  private finish(task: TaskDetail, status: TaskDetail["status"], message: string) {
    this.configs.delete(task);
    task.status = status;
    task.message = message;
    task.finishedAt = task.updatedAt = now();
    if (status === "failed" || status === "interrupted") task.error = message;
    try {
      save(task);
    } catch {
      task.status = "failed";
      task.error = task.message = "任务保存失败，请检查本地存储空间和权限";
    }
    this.notify(task);
  }

  private schedule() {
    const counts = { cli: 0, api: 0 };
    const campaigns = new Set<string>();
    for (const id of this.active.keys()) {
      const task = this.tasks.get(id)!;
      counts[task.engine]++;
      if (task.slug) campaigns.add(task.slug);
    }
    for (const task of this.tasks.values()) {
      if (task.status !== "queued" || (task.slug && campaigns.has(task.slug))) continue;
      // Reserve even when the first job is waiting for its engine, preserving campaign order.
      if (task.slug) campaigns.add(task.slug);
      if (counts[task.engine] >= limits[task.engine]) continue;
      counts[task.engine]++;
      void this.execute(task);
    }
  }

  private async execute(task: TaskDetail) {
    const controller = new AbortController();
    this.active.set(task.id, controller);
    const timer = setTimeout(() => controller.abort(), timeout);
    const config = this.configs.get(task)!;
    const { apiKey } = config;
    const redact = (text: string) => apiKey ? text.replaceAll(apiKey, "[已隐藏]") : text;
    let pending: NodeJS.Timeout | undefined;
    let checkpoint: NodeJS.Timeout | undefined;
    let outputOnly = true;
    let rawOutput = "";
    let writeFailed = false;
    const flush = () => { task.output = redact(rawOutput); };
    controller.signal.addEventListener("abort", flush, { once: true });
    try {
      task.status = "running";
      task.message = "正在读取任务资料";
      task.startedAt = task.updatedAt = now();
      save(task);
      this.notify(task);
      const base = task.platform ? task.prompt + "\n目标平台：" + task.platform : task.prompt;
      const run = prepareRun({
        prompt: task.copyVariants ? copyPrompt(base, task.rewrite?.original, task.rewrite?.feedback) : base,
        campaignSlug: task.slug, targetFile: task.file, skillId: task.skillId, platform: task.platform,
        engineOverride: task.engine, mode: task.mode, researchLevel: task.researchLevel,
      }, config);
      await run(event => {
        if (controller.signal.aborted) return;
        if (event.type === "chunk") {
          rawOutput += event.text;
          if (!task.output) flush();
        } else if (event.type === "done") rawOutput = event.outputText;
        else {
          outputOnly = false;
          task.message = redact(event.message);
          if (task.logs.at(-1) !== task.message) task.logs.push(task.message);
          if (task.logs.length > 100) task.logs.shift();
        }
        // Coalesce token bursts into at most ten snapshots per second.
        pending ??= setTimeout(() => {
          pending = undefined;
          if (controller.signal.aborted) return;
          flush();
          this.notify(task, outputOnly);
          outputOnly = true;
        }, 100);
        checkpoint ??= setTimeout(() => {
          checkpoint = undefined;
          if (controller.signal.aborted) return;
          flush();
          try {
            save(task);
          } catch {
            writeFailed = true;
            controller.abort();
          }
        }, 500);
      }, controller.signal);
      controller.signal.throwIfAborted();
      flush();
      if (!task.output.trim()) throw new Error("引擎未返回内容，请重试");
      if (task.copyVariants && !parseCopies(task.output).length)
        throw new Error("未收到三版可区分的完整文案。已保留原始输出，可重试。");
      this.finish(task, "succeeded", task.copyVariants ? "已生成 3 版，选一版复制、保存或重写。" : "已完成");
    } catch (error) {
      if (task.finishedAt) return;
      flush();
      const message = error instanceof Error ? redact(error.message) : "任务执行失败";
      this.finish(task, "failed", writeFailed ? "无法保存任务进度" : controller.signal.aborted ? "任务执行超时，请重试" : message);
    } finally {
      clearTimeout(timer);
      clearTimeout(pending);
      clearTimeout(checkpoint);
      this.active.delete(task.id);
      setImmediate(() => this.schedule());
    }
  }
}

// Next bundles route handlers separately. Keep one scheduler per local server process.
const host = globalThis as typeof globalThis & { marketerTaskQueue?: TaskQueue };
export function taskQueue() {
  return host.marketerTaskQueue ??= new TaskQueue();
}
