import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findTrack, finish, fitNarration, narrationArgs, prepareMusic, readCatalog, voiceShape } from "./audio.mjs";
import { lostTerms, parseScript, scriptSkeleton, spreadWords } from "./localize.mjs";

const bin = process.env.FFMPEG_DIR ?? "/opt/homebrew/opt/ffmpeg-full/bin";
const skip = fs.existsSync(`${bin}/ffmpeg`) ? false : "FFmpeg not found";
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-audio-")));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const at = (name) => path.join(dir, name);

test("narration is fitted to the video and never cut off", () => {
  const segments = [{ start: 0, text: "a" }, { start: 4, text: "b" }];
  const { fitted, tooLong } = fitNarration(segments, [2, 3.6], 1, 7);
  assert.deepEqual(tooLong, []);
  assert.deepEqual(fitted.map((s) => [s.start, s.tempo, s.end]), [[0, 1, 2], [4, 1.2, 7]]);
  assert.match(fitNarration(segments, [6, 1], 1, 7).tooLong[0], /segment 1 .*shorten/);
});

test("a voice needs a provider it knows, and a name without a path", () => {
  assert.ok(voiceShape.safeParse({ provider: "original" }).success);
  assert.ok(!voiceShape.safeParse({ provider: "say" }).success);
  assert.ok(!voiceShape.safeParse({ provider: "piper", voice: "../x" }).success);
});

test("only a licensed track inside the music folder is used", () => {
  const music = at("music");
  fs.mkdirSync(music);
  fs.writeFileSync(at("outside.wav"), "x");
  const track = { id: "a", file: "../outside.wav", title: "A", source: "me", license: "mine" };
  const write = (t) => fs.writeFileSync(path.join(music, "catalog.json"), JSON.stringify({ tracks: [t] }));
  write(track);
  assert.throws(() => findTrack(music, "a"), /inside/);
  assert.throws(() => findTrack(music, "b"), /not in/);
  write({ ...track, license: "" });
  assert.throws(() => readCatalog(music), /license/);
});

const plan = { landscape: { keeps: [[0, 4], [6, 10]], steps: [{ start: 0, title: "Deploy" }] }, portrait: null };
const word = (text, s, e) => ({ text, startMs: s * 1000, endMs: e * 1000, timestampMs: null, confidence: null });
const captions = [word("Run", 0.5, 1), word("kubectl.", 1, 2), word("Done.", 7, 8)];

test("a translation script follows the edit and must be complete", () => {
  const script = scriptSkeleton({ plan, captions, language: "vi", sourceLanguage: "en", voice: { provider: "original", speed: 1 } });
  assert.deepEqual(script.landscape.segments.map((s) => [s.start, s.source, s.text]), [[0.5, "Run kubectl.", ""], [5, "Done.", ""]]);
  const read = () => parseScript(script, { plan, captions, language: "vi" });
  assert.throws(read, /not translated yet/);
  script.landscape.steps[0].text = "Triển khai";
  script.landscape.segments.forEach((s, i) => { s.text = ["Chạy kubectl.", "Xong."][i]; });
  assert.ok(read());
  const retitled = { ...plan, landscape: { ...plan.landscape, steps: [{ start: 0, title: "Roll back" }] } };
  assert.throws(() => parseScript(script, { plan: retitled, captions, language: "vi" }), /other step titles/);
  assert.throws(() => parseScript(script, { plan: { ...plan, landscape: { ...plan.landscape, keeps: [[0, 10]] } }, captions, language: "vi" }), /changed since/);
  assert.equal(scriptSkeleton({ plan, captions, language: "en", sourceLanguage: "en" }).landscape.segments[1].text, "Done.");
});

test("lost technical terms are pointed out, and captions share a segment's time", () => {
  const source = "Run kubectl get pods --all in my-app on Kubernetes";
  assert.deepEqual(lostTerms([{ source, text: "Chạy kubectl get pods --all trong my-app trên Kubernetes" }], ["kubectl", "Kubernetes"]), []);
  assert.match(lostTerms([{ source, text: "Chạy lệnh" }], ["kubectl"])[0], /--all.*my-app.*kubectl/);
  assert.deepEqual(spreadWords([{ start: 1, end: 2, text: "ab abcdef" }]).map((w) => [w.startMs, w.endMs]), [[1000, 1250], [1250, 2000]]);
});

test("the finished video gets the narration, and music that ducks under it and loops", { skip }, () => {
  const ffmpeg = (...args) => execFileSync(`${bin}/ffmpeg`, ["-v", "error", "-y", ...args]);
  const probe = (file) => {
    const { format, streams } = JSON.parse(execFileSync(`${bin}/ffprobe`, ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]));
    return { duration: Number(format.duration), hasAudio: streams.some((s) => s.codec_type === "audio") };
  };
  const rms = (file, from, to, filter) => {
    const log = spawnSync(`${bin}/ffmpeg`, ["-ss", String(from), "-to", String(to), "-i", file, "-vn", "-af", `${filter},volumedetect`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
    const found = log.match(/mean_volume: (\S+) dB/);
    assert.ok(found, `${from}-${to}: ${log.slice(-600)}`);
    return Number(found[1]);
  };
  // A 3 s "voice" in the middle of 12 s, and a 7 s track so that it has to loop.
  ffmpeg("-f", "lavfi", "-i", "sine=f=3000:d=3", at("speech.wav"));
  ffmpeg(...narrationArgs([at("speech.wav")], [{ start: 4, tempo: 1 }], 12, at("narration.wav")));
  ffmpeg("-f", "lavfi", "-i", "color=s=64x64:d=12:r=30", "-f", "lavfi", "-t", "12", "-i", "anullsrc", "-c:v", "libx264", "-c:a", "aac", at("raw.mp4"));
  ffmpeg("-f", "lavfi", "-i", "sine=f=200:d=7", at("track.wav"));
  const track = { id: "a", title: "A", path: at("track.wav"), loop: false };
  const use = (level) => prepareMusic(track, { work: dir, ffmpeg, probe, loudness: () => ({ input_i: level }) });
  assert.throws(() => use(-Infinity), /silent/);
  assert.ok(Math.abs(probe(at("loop.wav")).duration - 5) < 0.1, "the loop is the track without the crossfade");
  const result = finish({ key: "t", narration: at("narration.wav") }, at("raw.mp4"), {
    music: use(-21), below: 16, step: (label) => at(`${label}.mp4`), ffmpeg, probe, normalize: () => false,
  });
  const music = "lowpass=f=400,lowpass=f=400";
  const quiet = rms(result, 2.5, 3.5, music);
  assert.ok(quiet - rms(result, 5, 6.5, music) > 6, "ducked while speaking");
  assert.ok(Math.abs(quiet - rms(result, 8.5, 9, music)) < 2, "back after speaking, past the end of the track");
  assert.ok(rms(result, 0, 0.3, music) < quiet - 10, "fades in");
  assert.ok(rms(result, 11.7, 12, music) < quiet - 10, "fades out");
  assert.ok(rms(result, 4.5, 6.5, "highpass=f=1500") > rms(result, 4.5, 6.5, music) + 10, "speech stays above the music");
  assert.ok(Math.abs(probe(result).duration - 12) < 0.1);
});
