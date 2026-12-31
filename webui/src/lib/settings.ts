import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

export type EngineMode = "cli" | "api";
export type CliProvider = "claude" | "codex" | "gemini";
export type ApiProtocol = "openai" | "anthropic" | "gemini";

export interface DetectedCli {
  id: CliProvider;
  label: string;
  command: string;
  available: boolean;
  path?: string;
  modeHint: string;
}

export interface EngineSettings {
  mode: EngineMode;
  cliProvider: CliProvider;
  cliModel: string;
  apiProtocol: ApiProtocol;
  apiBaseUrl: string;
  apiModel: string;
  apiKeyConfigured: boolean;
  apiKeyMasked: string;
}

export interface EngineSettingsUpdate {
  mode?: EngineMode;
  cliProvider?: CliProvider;
  cliModel?: string;
  apiProtocol?: ApiProtocol;
  apiBaseUrl?: string;
  apiModel?: string;
  apiKey?: string;
}

const DEFAULT_API_BASE_URL = "https://api.openai.com/v1";
const WEBUI_ROOT = process.cwd();
const ENV_LOCAL_PATH = path.join(WEBUI_ROOT, ".env.local");

const CLI_DEFS: Array<{ id: CliProvider; label: string; command: string; modeHint: string }> = [
  { id: "claude", label: "Claude Code", command: "claude", modeHint: "claude -p" },
  { id: "codex", label: "Codex CLI", command: "codex", modeHint: "codex app-server" },
  { id: "gemini", label: "Gemini CLI", command: "gemini", modeHint: "gemini -p" },
];

function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function readEnvLocal(): Record<string, string> {
  try {
    if (!fs.existsSync(ENV_LOCAL_PATH)) return {};
    return parseEnvFile(fs.readFileSync(ENV_LOCAL_PATH, "utf-8"));
  } catch {
    return {};
  }
}

function formatEnvValue(val: string): string {
  if (/[\s#"']/.test(val)) {
    return JSON.stringify(val);
  }
  return val;
}

export function writeEnvLocal(updates: Record<string, string | undefined>): void {
  const existingLines = fs.existsSync(ENV_LOCAL_PATH)
    ? fs.readFileSync(ENV_LOCAL_PATH, "utf-8").split(/\r?\n/)
    : [];
  const handled = new Set<string>();
  const nextLines: string[] = [];

  for (const rawLine of existingLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      nextLines.push(rawLine);
      continue;
    }
    const eq = rawLine.indexOf("=");
    if (eq === -1) {
      nextLines.push(rawLine);
      continue;
    }
    const key = rawLine.slice(0, eq).trim();
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      handled.add(key);
      const val = updates[key];
      if (val !== undefined && val !== "") {
        nextLines.push(`${key}=${formatEnvValue(val)}`);
      }
    } else {
      nextLines.push(rawLine);
    }
  }

  for (const [key, val] of Object.entries(updates)) {
    if (!handled.has(key) && val !== undefined && val !== "") {
      nextLines.push(`${key}=${formatEnvValue(val)}`);
    }
  }

  const content = nextLines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
  fs.writeFileSync(ENV_LOCAL_PATH, content, { mode: 0o600 });
}

export function detectLocalClis(): DetectedCli[] {
  return CLI_DEFS.map((def) => {
    try {
      const binPath = execFileSync("which", [def.command], {
        encoding: "utf-8",
        timeout: 2000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      return { ...def, available: Boolean(binPath), path: binPath || undefined };
    } catch {
      return { ...def, available: false };
    }
  });
}

export function maskSecret(secret: string): string {
  if (!secret) return "";
  if (secret.length <= 8) return "••••••••";
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

export function readRawEngineConfig(): {
  settings: EngineSettings;
  apiKey: string;
  detectedClis: DetectedCli[];
} {
  const fileEnv = readEnvLocal();
  const get = (k: string) => fileEnv[k] ?? process.env[k] ?? "";
  const detectedClis = detectLocalClis();

  const firstAvailableCli =
    detectedClis.find((c) => c.available)?.id ?? "claude";

  const rawMode = get("MC_ENGINE_MODE");
  const mode: EngineMode =
    rawMode === "api" || rawMode === "cli"
      ? rawMode
      : get("MC_API_KEY")
        ? "api"
        : "cli";

  const rawCli = get("MC_CLI_PROVIDER") as CliProvider;
  const cliProvider: CliProvider =
    rawCli === "claude" || rawCli === "codex" || rawCli === "gemini"
      ? rawCli
      : firstAvailableCli;

  const rawProto = get("MC_API_PROTOCOL") as ApiProtocol;
  const apiProtocol: ApiProtocol =
    rawProto === "openai" || rawProto === "anthropic" || rawProto === "gemini"
      ? rawProto
      : "openai";

  const apiKey = get("MC_API_KEY");

  return {
    settings: {
      mode,
      cliProvider,
      cliModel: get("MC_CLI_MODEL"),
      apiProtocol,
      apiBaseUrl: get("MC_API_BASE_URL") || DEFAULT_API_BASE_URL,
      apiModel: get("MC_API_MODEL"),
      apiKeyConfigured: Boolean(apiKey),
      apiKeyMasked: maskSecret(apiKey),
    },
    apiKey,
    detectedClis,
  };
}

function apiOrigin(base: string): string {
  const url = URL.canParse(base) ? new URL(base) : null;
  if (!url || !/^https?:\/\/[^/]/i.test(base) || /[@\s?#\\]/.test(base) || url.username || url.password) {
    throw new Error("API Base URL 格式无效，请填写不含凭据、查询参数和片段的 HTTP 或 HTTPS 地址");
  }
  return url.origin;
}

export function saveEngineSettings(update: EngineSettingsUpdate): EngineSettings {
  const current = readRawEngineConfig();
  const envUpdates: Record<string, string | undefined> = {};
  if (update.mode) envUpdates.MC_ENGINE_MODE = update.mode;
  if (update.cliProvider) envUpdates.MC_CLI_PROVIDER = update.cliProvider;
  if (update.cliModel !== undefined) envUpdates.MC_CLI_MODEL = update.cliModel.trim();
  if (update.apiProtocol) envUpdates.MC_API_PROTOCOL = update.apiProtocol;
  if (update.apiKey !== undefined && typeof update.apiKey !== "string") throw new Error("API Key 格式无效");
  if (update.apiBaseUrl !== undefined) {
    if (typeof update.apiBaseUrl !== "string") throw new Error("API Base URL 格式无效");
    // Persist the reset target so a stale process.env value cannot override it.
    const nextBase = update.apiBaseUrl.trim() || DEFAULT_API_BASE_URL;
    const nextOrigin = apiOrigin(nextBase);
    if (current.apiKey && !update.apiKey?.trim() && nextOrigin !== apiOrigin(current.settings.apiBaseUrl)) {
      throw new Error("更改 API Base URL 协议、主机或端口时须重新填写 API Key");
    }
    envUpdates.MC_API_BASE_URL = nextBase;
  }
  if (update.apiModel !== undefined) envUpdates.MC_API_MODEL = update.apiModel.trim();
  if (update.apiKey !== undefined && update.apiKey.trim() !== "") {
    envUpdates.MC_API_KEY = update.apiKey.trim();
  }

  writeEnvLocal(envUpdates);
  return readRawEngineConfig().settings;
}
