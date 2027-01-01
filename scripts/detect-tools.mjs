#!/usr/bin/env node
/**
 * detect-tools.mjs — Zero-dependency optional host-tool & skill detector.
 *
 * MarketerClaw ships 100% standalone with zero external npm dependencies.
 * When a user's workstation happens to have optional open-source CLIs or
 * companion skills installed (e.g. agent-reach, defuddle, ego-browser,
 * ghost-niche, wechat-layout, writing-core, shortdrama-producer), this script
 * reports which capability domains can upgrade from standalone [推断] to
 * real-data [实测] / native rendering — without coupling the repo to any
 * local machine or failing when nothing extra is installed.
 *
 * Usage:
 *   node scripts/detect-tools.mjs [--skill <mc-xxx>] [--capability <id>] [--json] [--raw-paths]
 *
 * Exit codes:
 *   0  Probe completed (whether mode is "enhanced" or "standalone")
 *   1  Invalid CLI arguments (unknown flag, unknown skill, or unknown capability)
 */

import { accessSync, constants, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { SKILLS } from "./skill-registry.mjs";

export const CAPABILITIES = Object.freeze({
  social_search: {
    label: "多平台社媒检索与评论/字幕提取",
    clis: ["agent-reach", "xreach", "yt-dlp", "mcporter"],
    skills: ["agent-reach"],
    envDirs: [],
    upgrade: "优先采集真实社媒帖文、高赞评论与视频字幕，关键数据标注 [实测·{来源}]",
    fallback: "退回通用 WebSearch 或用户提供数据，未实测项显式标注 [推断]",
    guardrail: "严格只读检索与抓取，禁止自动点赞/评论/发帖，禁止绕过登录墙或验证码",
  },
  web_extract: {
    label: "干净网页 Markdown 正文提取",
    clis: ["defuddle"],
    skills: ["defuddle"],
    envDirs: [],
    upgrade: "优先用 defuddle 提取竞品官网/落地页/行业文档干净正文并标注 [实测]",
    fallback: "退回内置 scripts/check-site-signals.mjs 或宿主基础网页读取",
    guardrail: "仅抓取公开可访问页面，遵守站点 robots 边界，不留存未脱敏隐私信息",
  },
  browser_readonly: {
    label: "已登录浏览器只读采样 / 广告库 / 视觉与 CWV 核验",
    clis: ["ego-browser", "playwright"],
    skills: ["ego-browser", "chrome-devtools"],
    envDirs: [],
    upgrade: "可只读采样广告透明库（Meta Ad Library / TikTok Creative Center）、创作者后台或页面渲染/CWV，标 [实测]",
    fallback: "退回内置 scripts/check-site-signals.mjs + 公开检索 + 用户导出 CSV/截图",
    guardrail: "严格只读采样与截图核验；禁止自动发布、投放下单、表单提交或绕过 CAPTCHA",
  },
  niche_scoring: {
    label: "跨平台供需缺口与蓝海确定性打分",
    clis: [],
    skills: ["ghost-niche"],
    envDirs: ["GHOST_NICHE_DIR"],
    upgrade: "先执行零 LLM token 的单话题确定性 scan 获取真实需求/供给/蓝海分，标 [实测]",
    fallback: "退回内置 7 维选品矩阵 + scripts/calc-marketing.mjs 利润模型",
    guardrail: "仅单话题确定性 scan 可直接跑；消耗外部 API 配额的深度/全量重扫命令须先获用户明确同意",
  },
  editorial_cn: {
    label: "中文全篇审读与公众号 HTML 排版",
    clis: [],
    skills: ["writing-core", "wechat-layout"],
    envDirs: [],
    upgrade: "按实际检测到的工具选择。writing-core 提供文体卡和全篇审读协议，wechat-layout 负责排版",
    fallback: "先通读全文，再核实事实、前后衔接和交付要求。风格提示供参考",
    guardrail: "独立审读最多一次初审和一次同会话复核。改后重读全文，差异只供定位。排版保留原文",
  },
  video_inspect: {
    label: "授权视频元数据与本地抽帧",
    clis: ["ffmpeg", "ffprobe", "yt-dlp"],
    skills: [],
    envDirs: [],
    upgrade: "对授权本地文件用 video-inspect.mjs 读取元数据（ffprobe）和抽帧（ffmpeg），由多模态模型或人工看片",
    fallback: "缺本地工具时向用户索取授权截图或观看记录，明确标注观察缺口",
    guardrail: "只处理已授权素材，检测到 yt-dlp 不代表允许下载，抽帧不等于已理解画面或验证成交",
  },
  media_assets: {
    label: "AI 生图 / 视频提示词专精 / 元数据合规核验",
    clis: ["gemini-api", "exiftool"],
    skills: ["shortdrama-producer", "gemini-api-cli", "image-generator"],
    envDirs: [],
    upgrade: "需要实图打样、Seedance/Gemini Omni 多镜分镜或图片 EXIF/C2PA 核验时按需调用对应能力",
    fallback: "输出 2026 生图/音画视频 Prompt 矩阵、单文件 poster.html 预览与人工元数据核查清单",
    guardrail: "视觉生成先出最小样张确认再扩量；所有 AI 素材必须保留显式/隐式标识合规要求",
  },
});

export const SKILL_CAPABILITIES = Object.freeze({
  "mc-research": ["social_search", "web_extract", "niche_scoring"],
  "mc-insight": ["social_search", "web_extract"],
  "mc-monitor": ["social_search", "web_extract", "browser_readonly"],
  "mc-selection": ["niche_scoring", "social_search", "web_extract"],
  "mc-kol": ["social_search", "browser_readonly"],
  "mc-content": ["social_search", "niche_scoring", "editorial_cn"],
  "mc-copy": ["editorial_cn", "web_extract"],
  "mc-poster": ["media_assets", "browser_readonly"],
  "mc-aigc": ["media_assets", "video_inspect", "social_search"],
  "mc-review": ["media_assets", "editorial_cn"],
  "mc-seo": ["web_extract", "browser_readonly"],
  "mc-geo": ["web_extract", "social_search"],
  "mc-dtc": ["web_extract", "browser_readonly"],
  "mc-diagnose": ["web_extract", "browser_readonly"],
});

function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isExecutableFile(p, platform) {
  if (!isFile(p)) return false;
  if (platform === "win32") return true;
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function expandHome(raw, homeDir) {
  if (!raw || !homeDir) return raw;
  if (raw === "~") return homeDir;
  if (raw.startsWith("~/") || raw.startsWith("~\\")) {
    return join(homeDir, raw.slice(2));
  }
  return raw;
}

function pluginSkillSubdirs(pluginsRoot) {
  if (!isDir(pluginsRoot)) return [];
  const dirs = [];
  try {
    for (const entry of readdirSync(pluginsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const candidate = join(pluginsRoot, entry.name, "skills");
      if (isDir(candidate)) dirs.push(candidate);
    }
  } catch {
    return [];
  }
  return dirs.sort();
}

export function defaultSkillRoots({ homeDir = homedir(), env = process.env } = {}) {
  const candidates = [];
  if (env?.MC_SKILL_ROOTS) {
    for (const raw of env.MC_SKILL_ROOTS.split(delimiter)) {
      const trimmed = raw.trim();
      if (trimmed) candidates.push(resolve(expandHome(trimmed, homeDir)));
    }
  }
  if (homeDir) {
    candidates.push(
      join(homeDir, ".agents", "skills"),
      join(homeDir, ".gemini", "skills"),
      join(homeDir, ".gemini", "config", "skills"),
      ...pluginSkillSubdirs(join(homeDir, ".gemini", "config", "plugins")),
      join(homeDir, ".claude", "skills"),
      join(homeDir, ".codex", "skills"),
      join(homeDir, ".openclaw", "skills"),
      join(homeDir, ".hermes", "skills"),
    );
  }
  const unique = [];
  const seen = new Set();
  for (const dir of candidates) {
    const abs = resolve(dir);
    if (!seen.has(abs)) {
      seen.add(abs);
      unique.push(abs);
    }
  }
  return unique;
}

export function findExecutable(name, { pathEnv = process.env.PATH ?? "", platform = process.platform, pathExt = process.env.PATHEXT } = {}) {
  if (!name || !pathEnv) return null;
  const pathSep = platform === "win32" ? ";" : ":";
  const exts =
    platform === "win32"
      ? (pathExt || ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .map((e) => e.trim())
          .filter(Boolean)
      : [""];

  for (const rawDir of pathEnv.split(pathSep)) {
    const dir = rawDir.trim();
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = join(dir, ext ? `${name}${ext.toLowerCase()}` : name);
      if (isExecutableFile(candidate, platform)) return candidate;
      if (ext) {
        const upperCandidate = join(dir, `${name}${ext.toUpperCase()}`);
        if (isExecutableFile(upperCandidate, platform)) return upperCandidate;
      }
    }
  }
  return null;
}

export function findInstalledSkill(name, skillRoots) {
  if (!name || !Array.isArray(skillRoots)) return null;
  for (const root of skillRoots) {
    const skillMd = join(root, name, "SKILL.md");
    if (isFile(skillMd)) return skillMd;
  }
  return null;
}

export function formatDisplayPath(absPath, homeDir, rawPaths = false) {
  if (rawPaths || !homeDir || !absPath) return absPath;
  const normalizedHome = resolve(homeDir);
  if (absPath === normalizedHome) return "~";
  if (absPath.startsWith(normalizedHome + sep)) {
    return `~${absPath.slice(normalizedHome.length)}`;
  }
  return absPath;
}

export function detectTools(options = {}) {
  const {
    skill = null,
    capability = null,
    homeDir = homedir(),
    env = process.env,
    pathEnv = env?.PATH ?? "",
    platform = process.platform,
    skillRoots = defaultSkillRoots({ homeDir, env }),
    rawPaths = false,
  } = options;

  if (skill !== null && !Object.hasOwn(SKILLS, skill)) {
    throw new Error(`Unknown MarketerClaw skill: "${skill}". Valid skills: ${Object.keys(SKILLS).sort().join(", ")}`);
  }
  if (capability !== null && !Object.hasOwn(CAPABILITIES, capability)) {
    throw new Error(`Unknown capability: "${capability}". Valid capabilities: ${Object.keys(CAPABILITIES).join(", ")}`);
  }

  let capIds;
  if (capability) {
    capIds = [capability];
  } else if (skill) {
    capIds = Object.hasOwn(SKILL_CAPABILITIES, skill) ? SKILL_CAPABILITIES[skill] : [];
  } else {
    capIds = Object.keys(CAPABILITIES);
  }

  const results = capIds.map((id) => {
    const spec = CAPABILITIES[id];
    const detected = [];
    for (const cli of spec.clis) {
      const hit = findExecutable(cli, { pathEnv, platform, pathExt: env?.PATHEXT });
      if (hit) {
        detected.push({ kind: "cli", name: cli, path: formatDisplayPath(hit, homeDir, rawPaths) });
      }
    }
    for (const sk of spec.skills) {
      const hit = findInstalledSkill(sk, skillRoots);
      if (hit) {
        detected.push({ kind: "skill", name: sk, path: formatDisplayPath(hit, homeDir, rawPaths) });
      }
    }
    for (const varName of spec.envDirs) {
      const val = env?.[varName]?.trim();
      const expanded = val ? resolve(expandHome(val, homeDir)) : null;
      if (expanded && isDir(expanded)) {
        detected.push({ kind: "env_dir", name: varName, path: formatDisplayPath(expanded, homeDir, rawPaths) });
      }
    }
    const available = detected.length > 0;
    return {
      id,
      label: spec.label,
      status: available ? "available" : "unavailable",
      detected,
      action: available ? spec.upgrade : spec.fallback,
      guardrail: spec.guardrail,
    };
  });

  const detectedCount = results.filter((r) => r.status === "available").length;
  return {
    mode: detectedCount > 0 ? "enhanced" : "standalone",
    scope: { skill, capability },
    summary: {
      detected_capabilities: detectedCount,
      total_capabilities: results.length,
    },
    ...(skill && results.length === 0
      ? { note: `${skill} 仅依赖 MarketerClaw 内置零依赖脚本，无需外部可选工具。` }
      : {}),
    capabilities: results,
  };
}

export function formatReport(result) {
  const scopeLabel = result.scope.capability
    ? `capability=${result.scope.capability}`
    : result.scope.skill
      ? `skill=${result.scope.skill}`
      : "all";
  const lines = [
    `MarketerClaw Optional Tool Probe (${scopeLabel})`,
    `Mode: ${result.mode} (${result.summary.detected_capabilities}/${result.summary.total_capabilities} capability domains detected)`,
  ];
  if (result.note) {
    lines.push(`Note: ${result.note}`);
    return lines.join("\n");
  }
  for (const cap of result.capabilities) {
    const icon = cap.status === "available" ? "[ENHANCED]" : "[FALLBACK]";
    const tools = cap.detected.length
      ? cap.detected.map((d) => `${d.kind}:${d.name} (${d.path})`).join(", ")
      : "none";
    lines.push("");
    lines.push(`${icon} ${cap.id} — ${cap.label}`);
    lines.push(`  Detected : ${tools}`);
    lines.push(`  Action   : ${cap.action}`);
    lines.push(`  Guardrail: ${cap.guardrail}`);
  }
  return lines.join("\n");
}

export function parseArgs(argv) {
  const opts = { skill: null, capability: null, json: false, rawPaths: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--raw-paths") {
      opts.rawPaths = true;
    } else if (arg === "--skill") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw new Error("--skill requires a skill name (e.g. --skill mc-research)");
      opts.skill = next;
      i += 1;
    } else if (arg.startsWith("--skill=")) {
      const val = arg.slice("--skill=".length).trim();
      if (!val) throw new Error("--skill requires a non-empty value");
      opts.skill = val;
    } else if (arg === "--capability") {
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) throw new Error("--capability requires a capability id");
      opts.capability = next;
      i += 1;
    } else if (arg.startsWith("--capability=")) {
      const val = arg.slice("--capability=".length).trim();
      if (!val) throw new Error("--capability requires a non-empty value");
      opts.capability = val;
    } else {
      throw new Error(`Unknown argument: "${arg}". Run with --help for usage.`);
    }
  }
  if (opts.skill && opts.capability) {
    throw new Error("Cannot combine --skill and --capability; pass one or neither.");
  }
  return opts;
}

const USAGE = `Usage: node scripts/detect-tools.mjs [--skill <mc-xxx>] [--capability <id>] [--json] [--raw-paths]

Options:
  --skill <mc-xxx>    Probe only optional capabilities mapped to a MarketerClaw skill
  --capability <id>   Probe a single capability (${Object.keys(CAPABILITIES).join(", ")})
  --json              Emit machine-readable JSON
  --raw-paths         Do not shorten $HOME prefix to ~
  -h, --help          Show this help text`;

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(process.argv[1]));
  } catch {
    return fileURLToPath(import.meta.url) === resolve(process.argv[1]);
  }
}

if (isMainModule()) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      process.stdout.write(`${USAGE}\n`);
      process.exit(0);
    }
    const result = detectTools({
      skill: opts.skill,
      capability: opts.capability,
      rawPaths: opts.rawPaths,
    });
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatReport(result)}\n`);
    }
    process.exit(0);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }
}
