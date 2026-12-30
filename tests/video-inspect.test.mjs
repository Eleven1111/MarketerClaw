import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findExecutable } from "../scripts/detect-tools.mjs";
import { inspectVideo } from "../scripts/video-inspect.mjs";

const script = fileURLToPath(new URL("../scripts/video-inspect.mjs", import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "mc-inspect-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const video = join(dir, "local sample.mp4");
  writeFileSync(video, "sample");
  return { dir, video, outDir: join(dir, "frames") };
}

test("offline inspection returns only a content identifier and explicit gaps", t => {
  const { video, outDir } = fixture(t);
  const expected = {
    available: false, source: "sha256:" + createHash("sha256").update("sample").digest("hex"),
    duration: null, width: null, height: null, fps: null, hasAudio: null, codec: null, frames: [],
    gap: "本机未安装 ffprobe/ffmpeg，无法自动读取视频元数据与抽帧；请安装 ffmpeg 或由人工/多模态工具补充观察",
    executionAuthorized: false,
  };
  assert.deepEqual(inspectVideo(video, { pathEnv: "", outDir }), expected);
  assert.deepEqual(inspectVideo(video, { env: { PATH: "" } }), expected);
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [script, video], { env: { PATH: "" } })), expected);
  assert.equal(existsSync(outDir), false);
});

test("file, directory, symlink and option checks precede optional probes", t => {
  const { dir, video, outDir } = fixture(t);
  const options = { pathEnv: "" };
  assert.throws(() => inspectVideo(dir, options), /普通文件/);
  assert.throws(() => inspectVideo(video, { ...options, outDir: video }), /目录/);
  assert.throws(() => inspectVideo(video, { ...options, maxBytes: 5 }), /maxBytes/);
  for (const bad of [{ maxFrames: 1.5 }, { intervalSec: 0 }, { maxBytes: Infinity }]) {
    assert.throws(() => inspectVideo(video, { ...options, ...bad }));
  }
  symlinkSync(video, join(dir, "linked.mp4"));
  assert.throws(() => inspectVideo(join(dir, "linked.mp4"), options), /链接/);
  symlinkSync(dir, outDir);
  for (const path of [outDir, join(outDir, "child")]) {
    assert.throws(() => inspectVideo(video, { ...options, outDir: path }), /链接/);
  }
});

test("ffprobe alone preserves metadata, including rational fps, and reports missing extraction", t => {
  const { dir, video, outDir } = fixture(t);
  const data = { streams: [{ codec_type: "video", codec_name: "h264", duration: "2.5",
    width: 240, height: 320, avg_frame_rate: "0/0", r_frame_rate: "30000/1001" }] };
  writeFileSync(join(dir, "ffprobe"), "#!/bin/sh\nprintf '%s' '" + JSON.stringify(data) + "'\n", { mode: 0o700 });
  const result = inspectVideo(video, { pathEnv: dir, outDir });
  assert.equal(result.available, true);
  assert.equal(result.duration, 2.5);
  assert.equal(result.fps, 30000 / 1001);
  assert.equal(result.hasAudio, false);
  assert.equal(result.codec, "h264");
  assert.deepEqual(result.frames, []);
  assert.match(result.gap, /ffmpeg/);
  assert.equal(existsSync(outDir), false);
});

test("local ffmpeg and ffprobe extract bounded, evenly spaced JPEGs without overwriting files", t => {
  const { dir, video, outDir } = fixture(t);
  const ffmpeg = findExecutable("ffmpeg"), ffprobe = findExecutable("ffprobe");
  if (!ffmpeg || !ffprobe) {
    t.diagnostic("Optional ffmpeg suite unavailable, checking the local fallback.");
    const result = inspectVideo(video, { pathEnv: "" });
    assert.equal(result.available, false);
    return;
  }
  execFileSync(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=800x400:rate=10",
    "-f", "lavfi", "-i", "anullsrc", "-t", "3", "-c:v", "mpeg4", "-c:a", "aac", video]);
  const metadata = inspectVideo(video);
  assert.equal(metadata.available, true);
  assert.equal(metadata.hasAudio, true);
  assert.equal(metadata.codec, "mpeg4");
  assert.equal(metadata.width, 800);
  assert.equal(metadata.height, 400);
  assert.equal(metadata.fps, 10);
  assert.equal(metadata.duration, 3);
  assert.deepEqual(metadata.frames, []);
  const result = JSON.parse(execFileSync(process.execPath, [script, video, "--out", outDir,
    "--max-frames", "3", "--interval", "0.1", "--max-bytes", "268435456"]));
  assert.equal(result.executionAuthorized, false);
  assert.equal(result.inspectedBy, "本地 ffprobe+ffmpeg 抽帧预处理（画面与语义仍须多模态模型或人工复核）");
  assert.deepEqual(result.frames, [1, 2, 3].map(index => ({
    index, timeSec: index - 1, file: join(outDir, "frame-00" + index + ".jpg"),
  })));
  for (const { file } of result.frames) assert.equal(readFileSync(file).readUInt16BE(), 0xffd8);
  const frame = inspectVideo(result.frames[0].file);
  assert.equal(frame.width, 640);
  assert.equal(frame.height, 320);
  assert.throws(() => inspectVideo(video, { outDir }), /EEXIST/);
  symlinkSync(video, join(dir, "frame-001.jpg"));
  const before = readFileSync(video);
  assert.throws(() => inspectVideo(video, { outDir: dir }), /EEXIST/);
  assert.deepEqual(readFileSync(video), before);
  assert.deepEqual(inspectVideo(video, { outDir: join(dir, "defaults") }).frames.map(f => f.timeSec), [0, 2]);
});
