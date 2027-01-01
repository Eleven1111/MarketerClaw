import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";

type RunOptions = {
  command: string;
  cwd: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
  onText: (text: string) => void;
};

function failure(error: { message?: string; codexErrorInfo?: unknown } | undefined) {
  // Never copy raw transport diagnostics, URLs or credentials into a saved task.
  const code = error?.codexErrorInfo;
  const message = error?.message;
  if (typeof code === "string" && /^[a-zA-Z]{1,40}$/.test(code)) {
    return new Error(`Codex 生成失败（${code}）`);
  }
  if (message && /^[\p{L} ，。！？、.-]{1,120}$/u.test(message) && !/[a-zA-Z-]{18}|bearer|token|key/i.test(message)) {
    return new Error(`Codex 生成失败：${message}`);
  }
  return new Error("Codex 生成失败，请检查登录、额度或模型设置");
}

// POSIX spawn(detached: true) owns a new process group. A CLI wrapper can exit
// before its workers, even if they inherited neither stdout nor stderr.
export function reapCodexWorkers(child: ChildProcess) {
  if (process.platform !== "win32" && child.pid) {
    const group = -child.pid;
    child.once("exit", () => {
      try { process.kill(group, "SIGKILL"); } catch { /* Group already gone. */ }
    });
  }
}

// null is reserved for a confirmed legacy CLI, before any prompt was sent.
export function runCodexAppServer({ command, cwd, model, prompt, signal, onText }: RunOptions) {
  signal.throwIfAborted();
  return new Promise<string | null>((resolve, reject) => {
    const child = spawn(command, ["app-server", "--listen", "stdio://"], {
      cwd, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "pipe"],
    });
    reapCodexWorkers(child);
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    let threadId = "";
    let turnId = "";
    let phase: "initialize" | "thread" | "turn" | "running" = "initialize";
    let diagnostic = "";
    let settled = false;
    let closed = false;
    let interruptTimer: NodeJS.Timeout | undefined;
    let killTimer: NodeJS.Timeout | undefined;
    const startup = setTimeout(() => finish(new Error("Codex 启动或确认任务超时")), 15_000);

    function send(method: string, params: object, id?: number) {
      child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    }

    function kill() {
      if (closed || !child.pid || child.exitCode != null || child.signalCode != null) return;
      try {
        if (process.platform === "win32") child.kill("SIGKILL");
        else process.kill(-child.pid, "SIGKILL");
      } catch { /* Already exited. */ }
    }

    function finish(result: string | null | Error) {
      if (settled) return;
      settled = true;
      clearTimeout(startup);
      clearTimeout(interruptTimer);
      signal.removeEventListener("abort", interrupt);
      lines.close();
      child.stdin.end();
      if (!closed) killTimer = setTimeout(kill, 2000);
      if (signal.aborted) reject(signal.reason);
      else if (result instanceof Error) reject(result);
      else resolve(result);
    }

    function disconnected() {
      finish(new Error("Codex 连接中断，未收到任务结束事件"));
    }

    function interrupt() {
      if (phase === "initialize" || phase === "thread") return finish(signal.reason);
      // A turn may already be running before its id reaches us. Keep reading
      // just long enough to interrupt it, ignoring all subsequent draft text.
      clearTimeout(startup);
      interruptTimer = setTimeout(() => {
        kill();
        finish(signal.reason);
      }, 2000);
      if (turnId) send("turn/interrupt", { threadId, turnId }, 4);
    }

    child.stderr.setEncoding("utf8").on("data", text => {
      if (phase === "initialize") diagnostic = (diagnostic + text).slice(-2048);
    });
    child.once("close", code => {
      closed = true;
      clearTimeout(killTimer);
      const unsupported = /unrecognized subcommand ['`"]app-server|unexpected argument ['`"]--listen/i;
      if (phase === "initialize" && code === 2 && unsupported.test(diagnostic)) finish(null);
      else disconnected();
    });
    child.on("error", disconnected);
    child.stderr.on("error", disconnected);
    lines.on("error", disconnected);
    // A legacy binary can close its pipes before its exit code is available.
    const pipeClosed = () => { if (phase !== "initialize") disconnected(); };
    child.stdin.on("error", pipeClosed);
    lines.once("close", pipeClosed);
    signal.addEventListener("abort", interrupt, { once: true });

    // Keep progress, tool output and reasoning out of the draft. Older models omit phase.
    const messages = new Map<string, string>();
    const completed = new Set<string>();
    let output = "";
    let finalMessage = false;
    function append(id: string, text: string) {
      if (typeof text !== "string") throw new Error("Invalid delta");
      if (!text) return;
      const previous = messages.get(id) ?? "";
      const chunk = !previous && output ? "\n\n" + text : text;
      messages.set(id, previous + text);
      output += chunk;
      onText(chunk);
    }

    lines.on("line", line => {
      if (settled || !line.trim()) return;
      try {
        const { id, method, result, error, params } = JSON.parse(line);
        if (method && id != null) {
          // Background drafts cannot grant interactive approvals.
          return finish(new Error("Codex 请求交互确认，后台任务无法继续"));
        }
        if (error) return finish(failure(error));

        // A notification can precede the RPC reply. Whichever arrives first
        // identifies the only submitted turn, including during cancellation.
        const started = method === "turn/started" && params?.threadId === threadId;
        if (phase === "turn" && (id === 3 || started)) {
          turnId = (started ? params : result)?.turn?.id;
          if (!turnId) return disconnected();
          clearTimeout(startup);
          phase = "running";
          if (signal.aborted) send("turn/interrupt", { threadId, turnId }, 4);
          return;
        }
        if (signal.aborted) {
          if (method === "turn/completed" && params?.threadId === threadId && params.turn?.id === turnId) {
            finish(signal.reason);
          }
          return;
        }
        if (id === 1 && phase === "initialize") {
          phase = "thread";
          send("initialized", {});
          send("thread/start", { cwd, ephemeral: true, sandbox: "read-only",
            approvalPolicy: "never", model: model || undefined }, 2);
        } else if (id === 2 && phase === "thread") {
          threadId = result?.thread?.id;
          if (!threadId) return disconnected();
          phase = "turn";
          startup.refresh();
          send("turn/start", { threadId, input: [{ type: "text", text: prompt }] }, 3);
        } else if (phase === "running" && params?.threadId === threadId) {
          if (method === "turn/completed" && params.turn?.id === turnId) {
            const { status } = params.turn;
            if (status === "interrupted") return finish(new Error("Codex 生成中断"));
            if (status !== "completed" || params.turn.error) return finish(failure(params.turn.error));
            return finish(finalMessage && !messages.size && output.trim() ? output : new Error("Codex 未返回完整正文"));
          }
          if (params.turnId !== turnId) return;
          if (method === "error" && params.willRetry === false) {
            return finish(failure(params.error));
          }
          if (method === "item/agentMessage/delta") {
            if (messages.has(params.itemId)) append(params.itemId, params.delta);
            return;
          }
          const item = params.item;
          if (item?.type !== "agentMessage" || item.phase === "commentary" || completed.has(item.id)) return;
          if (method === "item/started") {
            if (!messages.has(item.id)) messages.set(item.id, "");
          } else if (method === "item/completed") {
            const previous = messages.get(item.id) ?? "";
            if (!item.text.startsWith(previous)) return finish(new Error("Codex 正文与增量不一致，请核对后重试"));
            append(item.id, item.text.slice(previous.length));
            messages.delete(item.id);
            completed.add(item.id);
            finalMessage = item.phase !== "partial_answer" && !!item.text.trim();
          }
        }
      } catch {
        finish(new Error("Codex 消息解析失败，生成已中断"));
      }
    });
    send("initialize", { clientInfo: { name: "marketerclaw", title: "MarketerClaw", version: "0.1.0" } }, 1);
  });
}
