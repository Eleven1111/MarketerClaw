#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { findExecutable } from "./detect-tools.mjs";
import { isMain } from "./is-main.mjs";

const usage = "Usage: node scripts/video-inspect.mjs <video-file> [--out <frames-dir>] [--interval 2] [--max-frames 12] [--max-bytes 268435456]";
const positive = value => Number.isFinite(value) && value > 0 ? value : null;
function rate(value) {
  const [n, d = 1] = String(value).split("/");
  return positive(Number(n) / Number(d));
}

function checkDirectory(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw Error("输出目录及父目录必须为真实目录，禁止符号链接");
}

export function inspectVideo(videoPath, options = {}) {
  const { env = process.env, pathEnv = env.PATH ?? "", maxBytes = 268435456,
    intervalSec = 2, maxFrames = 12 } = options;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw Error("maxBytes 必须为正整数");
  if (!Number.isSafeInteger(maxFrames) || maxFrames <= 0) throw Error("maxFrames 必须为正整数");
  if (!positive(intervalSec)) throw Error("intervalSec 必须为正数");
  const video = resolve(videoPath);
  const stat = lstatSync(video);
  if (!stat.isFile()) throw Error("视频必须为普通文件，禁止符号链接");
  if (stat.size > maxBytes) throw Error("视频超过 maxBytes 字节上限");
  const outDir = options.outDir == null ? null : resolve(options.outDir);
  if (outDir) {
    checkDirectory(dirname(outDir));
    checkDirectory(outDir);
  }

  const source = "sha256:" + createHash("sha256").update(readFileSync(video)).digest("hex");
  const search = { pathEnv, pathExt: env.PATHEXT };
  const probe = findExecutable("ffprobe", search);
  const ffmpeg = findExecutable("ffmpeg", search);
  const result = { available: Boolean(probe), source, duration: null, width: null, height: null,
    fps: null, hasAudio: null, codec: null, frames: [], executionAuthorized: false };
  if (!probe) {
    result.gap = "本机未安装 ffprobe/ffmpeg，无法自动读取视频元数据与抽帧；请安装 ffmpeg 或由人工/多模态工具补充观察";
    return result;
  }

  // Keep playlist inputs from opening network protocols, even when named like local videos.
  const local = ["-protocol_whitelist", "file"];
  const run = { env, timeout: 30000, maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] };
  const { streams = [], format } = JSON.parse(execFileSync(probe, [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", ...local, video,
  ], run));
  const stream = streams.find(s => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!stream) throw Error("文件不含视频流");
  result.duration = positive(Number(format?.duration)) ?? positive(Number(stream.duration));
  result.width = positive(Number(stream.width));
  result.height = positive(Number(stream.height));
  result.fps = rate(stream.avg_frame_rate) ?? rate(stream.r_frame_rate);
  result.hasAudio = streams.some(s => s.codec_type === "audio");
  result.codec = stream.codec_name ?? null;
  if (!outDir) return result;
  if (!ffmpeg) {
    result.gap = "本机缺少 ffmpeg，仅取得元数据，画面待补充";
    return result;
  }

  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  checkDirectory(dirname(outDir));
  checkDirectory(outDir);
  const step = Math.max(intervalSec, (result.duration ?? 0) / maxFrames);
  for (let i = 0; i < maxFrames; i++) {
    const timeSec = i * step;
    if (result.duration && timeSec >= result.duration) break;
    const index = i + 1;
    const file = join(outDir, "frame-" + String(index).padStart(3, "0") + ".jpg");
    // ffmpeg writes to stdout. Exclusive creation prevents following a pre-existing frame symlink.
    const jpeg = execFileSync(ffmpeg, ["-v", "error", "-nostdin", ...local, "-ss", String(timeSec),
      "-i", video, "-map", "0:V:0", "-frames:v", "1", "-vf", "scale='min(640,iw)':-2",
      "-q:v", "5", "-c:v", "mjpeg", "-f", "image2pipe", "pipe:1"], run);
    if (!jpeg.length) break;
    writeFileSync(file, jpeg, { flag: "wx", mode: 0o600 });
    result.frames.push({ index, timeSec, file });
  }
  result.inspectedBy = "本地 ffprobe+ffmpeg 抽帧预处理（画面与语义仍须多模态模型或人工复核）";
  if (!result.frames.length) result.gap = "未提取到有效画面，请人工检查源文件";
  return result;
}

if (isMain(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      out: { type: "string" }, interval: { type: "string", default: "2" },
      "max-frames": { type: "string", default: "12" }, "max-bytes": { type: "string", default: "268435456" },
    } });
    if (positionals.length !== 1) throw Error(usage);
    console.log(JSON.stringify(inspectVideo(positionals[0], { outDir: values.out,
      intervalSec: Number(values.interval), maxFrames: Number(values["max-frames"]),
      maxBytes: Number(values["max-bytes"]) }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
