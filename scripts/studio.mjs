// Turns a storyboard into finished videos. Everything is kept under a hash of what shapes it, so only changes are made again.
// Media lives in ~/Documents/video-maker (override: VIDEO_MAKER_MEDIA). This command never reads raw/ and never publishes.
// new <id>                -> projects/<id>.json, a small storyboard to start from
// check <id> [options]    -> validates, speaks, and draws every scene once with a layout audit: results/<id>-sheet-*.jpg
// render <id> [options]   -> results/<id>.<lang>-<platform>.{mp4,srt,jpg} and results/<id>-report.{json,md}
// review <file in results/> -> measures a finished video
// analyze <name>          -> measures a proposed recording and suggests edits: results/<name>-analysis.{json,md}
// options: --platform tiktok,youtube,linkedin  --lang vi,en  --style NAME  --preview  --replace
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { bundle } from "@remotion/bundler";
import { serializeSrt } from "@remotion/captions";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { FPS } from "../src/timeline.js";
import { LANGUAGES, parseStoryboard, platformNames } from "../studio/storyboard.js";
import { PLATFORMS, STYLES } from "../studio/styles.js";
import { captionsOf, cues, inLanguage, sceneTime, withoutStars } from "../studio/time.js";
import { analyzeRecording } from "./analyze.mjs";
import { findTrack, narrationArgs, prepareMusic } from "./audio.mjs";
import { ffmpeg, loudness, normalize, probe } from "./ffmpeg.mjs";
import { approvedVideo, fresh, lock, readJson, save, sha256, sha256File, videoName } from "./media.mjs";
import { describeReview, measure, TARGET } from "./review.mjs";
import { mixSound, writeEffects } from "./sound.mjs";
import { mismatch } from "./spoken.mjs";
import { LIMIT, listen, speakAll } from "./voice.mjs";

const root = path.resolve(import.meta.dirname, "..");
const library = path.resolve(process.env.VIDEO_MAKER_MEDIA ?? path.join(os.homedir(), "Documents/video-maker"));
const folder = (name) => path.join(library, name);
const results = folder("results");
const cache = folder("cache");
const work = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-studio-"));
const partials = [];
process.on("exit", () => [work, ...partials].forEach((f) => fs.rmSync(f, { recursive: true, force: true })));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));

// Preview is for a quick look: half the size, half the frames and a rougher picture.
const PROFILES = {
  production: { fps: FPS, scale: 1, crf: 17, jpegQuality: 92, x264Preset: "medium" },
  preview: { fps: FPS / 2, scale: 0.5, crf: 27, jpegQuality: 70, x264Preset: "veryfast" },
};
const CONCURRENCY = Number(process.env.VIDEO_MAKER_CONCURRENCY) || Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2)));
// Measured on an M2: the graphics chip draws 33 frames a second where the processor alone draws 19. See docs/studio.md.
const chromiumOptions = { gl: process.platform === "darwin" ? "angle" : null };

// What draws a scene. storyboard.js only checks the input.
const codeHash = () => sha256([...fs.readdirSync(path.join(root, "studio")).filter((f) => f !== "storyboard.js").sort().map((f) => path.join(root, "studio", f)), path.join(root, "src/timeline.js"), path.join(root, "package-lock.json")].map(sha256File).join());
const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(0)}s`;

function choose(value, allowed, name, fallback) {
  const list = value ? [...new Set(value.split(",").map((s) => s.trim()).filter(Boolean))] : fallback;
  const wrong = list.find((v) => !allowed.includes(v));
  if (wrong || !list.length) throw new Error(`--${name} must be one or more of ${allowed.join(", ")}${wrong ? `, not "${wrong}"` : ""}`);
  return list;
}

/** Read a storyboard and the terms its owner never wants to publish. */
function open(id, options) {
  if (!id || id !== videoName(id)) throw new Error(`"${id}" is not a storyboard name. Use the file name in projects/ without .json`);
  const file = path.join(folder("projects"), `${id}.json`);
  if (!fs.existsSync(file)) throw new Error(`${file} is missing. Start one with: node scripts/studio.mjs new ${id}`);
  let value;
  try { value = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  const languages = choose(options.lang, LANGUAGES, "lang", LANGUAGES.filter((l) => value.voices?.[l]));
  const platforms = choose(options.platform, platformNames, "platform", ["tiktok"]);
  if (options.style && !Object.hasOwn(STYLES, options.style)) throw new Error(`--style must be ${Object.keys(STYLES).join(", ")}, not "${options.style}"`);
  const terms = path.join(library, "private-terms.txt");
  const privateTerms = fs.existsSync(terms) ? fs.readFileSync(terms, "utf8").split("\n").map((t) => t.trim()).filter(Boolean) : [];
  const board = parseStoryboard(value, { languages, privateTerms });
  if (fs.statfsSync(library).bavail * fs.statfsSync(library).bsize < 8e8) throw new Error("less than 0.8 GB of disk space is free. Free some first, for example by deleting the cache/ folder in the media folder");
  fs.mkdirSync(results, { recursive: true });
  fs.mkdirSync(cache, { recursive: true });
  partials.push(lock(path.join(results, `${id}-studio-lock`)));
  return { id, board, languages, platforms, style: options.style ?? board.style };
}

/** Narration of every language, and the timing of every scene that follows from it. */
async function narrate({ board, languages }) {
  const spoken = {};
  for (const lang of languages) {
    const sentences = board.scenes.flatMap((s) => s.say?.[lang] ?? []);
    const voice = board.voices[lang];
    const takes = sentences.length ? await speakAll({ voice, lang, sentences, cache, work, recordings: folder("voice") }) : [];
    let next = 0;
    const scenes = board.scenes.map((scene) => {
      const mine = (scene.say?.[lang] ?? []).map(() => takes[next++]);
      return { scene, takes: mine, time: sceneTime(scene, lang, mine.map((t) => t.duration / voice.speed)) };
    });
    spoken[lang] = { scenes, voice, takes };
  }
  return spoken;
}

/** The Remotion side: one bundle and one browser for every piece of a run. */
async function startDrawing(board) {
  const media = path.join(work, "public");
  fs.mkdirSync(media, { recursive: true });
  const footage = {};
  for (const scene of board.scenes.filter((s) => s.kind === "footage")) {
    const approved = approvedVideo(results, scene.video, scene.format);
    const file = `footage-${approved.sha256.slice(0, 16)}.mp4`;
    const copy = path.join(media, file);
    if (!fs.existsSync(copy)) fs.copyFileSync(approved.file, copy, fs.constants.COPYFILE_FICLONE);
    if (sha256File(copy) !== approved.sha256) throw new Error(`${approved.file} changed while it was copied. Run this again`); // the copy is what is drawn
    const { width, height, duration } = probe(copy);
    if (scene.end > duration) throw new Error(`scene "${scene.id}": ends at ${scene.end}s but the video is ${duration.toFixed(1)}s long`);
    footage[scene.id] = { file, ratio: width / height };
  }
  const code = codeHash();
  let started;
  const start = () => (started ??= (async () => ({
    serveUrl: await bundle({ entryPoint: path.join(root, "studio/index.tsx"), publicDir: media, outDir: path.join(work, "bundle") }),
    puppeteerInstance: await openBrowser("chrome", { logLevel: "error", chromiumOptions }),
    chromiumOptions,
  }))());
  const props = (piece, audit) => ({ ...piece, scene: { ...piece.scene, ...footage[piece.scene.id] }, audit });
  const key = (piece, extra) => sha256(JSON.stringify([code, props(piece, false), extra])).slice(0, 32);
  const composition = async (on, inputProps) => selectComposition({ ...on, id: "scene", inputProps, logLevel: "error" });
  return {
    /** The last full frame of a scene, drawn once with the layout audit. Returns the picture, or the problems. */
    async still(piece) {
      const file = path.join(cache, `still-${key(piece)}.jpg`);
      if (fs.existsSync(file)) return { file, problems: [] };
      const on = await start();
      const inputProps = props(piece, true);
      const partial = fresh(`${file}.${process.pid}.partial.jpg`);
      partials.push(partial);
      try {
        const frame = Math.max(0, piece.time.frames - Math.ceil(STYLES[piece.style].motion.exit * FPS) - 2);
        await renderStill({ ...on, composition: await composition(on, inputProps), inputProps, output: partial, frame, imageFormat: "jpeg", jpegQuality: 88, scale: 0.5, logLevel: "error" });
      } catch (e) {
        const found = /LAYOUT (\[.*?\])(?:\n|$)/s.exec(e.message);
        if (!found) throw e;
        return { problems: JSON.parse(found[1]) };
      }
      fs.renameSync(partial, file);
      return { file, problems: [] };
    },
    async video(piece, profile) {
      const file = path.join(cache, `scene-${key(piece, PROFILES[profile])}.mp4`);
      if (fs.existsSync(file)) return { file, made: false };
      const on = await start();
      const { fps, ...quality } = PROFILES[profile];
      const inputProps = { ...props(piece, false), fps };
      const partial = fresh(`${file}.${process.pid}.partial.mp4`);
      partials.push(partial);
      await renderMedia({ ...on, composition: await composition(on, inputProps), inputProps, codec: "h264", muted: true, outputLocation: partial, concurrency: CONCURRENCY, pixelFormat: "yuv420p", colorSpace: "bt709", imageFormat: "jpeg", logLevel: "error", ...quality });
      const { frames } = probe(partial);
      const wanted = (piece.time.frames * fps) / FPS;
      if (frames !== wanted) throw new Error(`scene "${piece.scene.id}" has ${frames} frames instead of ${wanted}`);
      fs.renameSync(partial, file);
      return { file, made: true };
    },
    async stop() { if (started) await (await started).puppeteerInstance.close({ silent: true }); },
  };
}

/** What the template needs to draw each scene. Narration is left out: the template gets its words with their times. */
const pieces = ({ board, style }, spoken, platform, lang) => spoken[lang].scenes.map(({ scene: { say, from, hold, seconds: _, ...scene }, time }, index) => ({ style, platform, lang, label: board.label, scene, time, index, count: board.scenes.length }));

/** Draw the last frame of every scene, a few at a time. Throws one error with every layout problem. */
async function auditAll(drawing, job, spoken) {
  const list = job.platforms.flatMap((platform) => job.languages.flatMap((lang) => pieces(job, spoken, platform, lang)));
  const done = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, list.length) }, async () => { while (next < list.length) { const i = next++; done[i] = await drawing.still(list[i]); } }));
  const problems = done.flatMap((d, i) => d.problems.map((p) => `scene "${list[i].scene.id}", ${list[i].platform}, ${list[i].lang}: ${p}`));
  if (problems.length) throw new Error(`the layout has problems. Shorten the text or use fewer items:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return list.map((piece, i) => ({ ...piece, file: done[i].file }));
}

function sheet(files, output, tall) {
  const columns = Math.min(files.length, tall ? 5 : 3);
  const list = path.join(work, "sheet.txt");
  fs.writeFileSync(list, files.map((f) => `file '${f.replaceAll("'", "'\\''")}'\nduration 1`).join("\n"));
  ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-vf", `scale=${tall ? 400 : 800}:-2,tile=${columns}x${Math.ceil(files.length / columns)}:padding=10:color=gray`, "-frames:v", "1", "-q:v", "3", fresh(output));
}

async function check(id, options) {
  const job = open(id, options);
  const spoken = await narrate(job);
  const drawing = await startDrawing(job.board);
  try {
    const drawn = await auditAll(drawing, job, spoken);
    for (const platform of job.platforms) for (const lang of job.languages) {
      const output = path.join(results, `${id}-sheet-${platform}-${lang}.jpg`);
      sheet(drawn.filter((d) => d.platform === platform && d.lang === lang).map((d) => d.file), output, PLATFORMS[platform].tall);
      console.log(`Look at ${output}`);
    }
  } finally { await drawing.stop(); }
  for (const lang of job.languages) console.log(`${lang}: ${(spoken[lang].scenes.reduce((n, s) => n + s.time.frames, 0) / FPS).toFixed(1)}s. ${spoken[lang].scenes.map((s) => `${s.scene.id} ${(s.time.frames / FPS).toFixed(1)}s`).join(", ")}`);
  for (const lang of job.languages) for (const t of spoken[lang].takes.filter((t) => t.off > LIMIT)) console.log(`Listen to this ${lang} sentence: "${t.text}" was heard as "${t.heard}"`);
}

/** Narration, effects and music of one language, mixed into one file that fits the picture. Kept under its own hash. */
function sound({ board }, { scenes, voice }, lang, music) {
  const total = scenes.reduce((n, s) => n + s.time.frames, 0) / FPS;
  const placed = [], files = [], sounds = [];
  let at = 0;
  scenes.forEach(({ scene, takes, time }, i) => {
    takes.forEach((t, n) => { files.push(t.file); placed.push({ start: at + time.sentences[n].start, tempo: voice.speed }); });
    if (board.sfx) sounds.push(...cues(scene, lang, time, i === 0).map((c) => ({ ...c, at: at + c.at })));
    at += time.frames / FPS;
  });
  const key = sha256(JSON.stringify([3, total, placed, files.map((f) => path.basename(f)), sounds, music && [sha256File(music.track), board.music.below], sha256File(path.join(root, "scripts/sound.mjs")), sha256File(path.join(root, "scripts/audio.mjs"))])).slice(0, 32);
  const mixed = path.join(cache, `mix-${key}.wav`);
  if (fs.existsSync(mixed)) return { file: mixed, made: false };
  const narration = path.join(work, "narration.wav");
  if (files.length) ffmpeg(...narrationArgs(files, placed, total, fresh(narration)));
  else ffmpeg("-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", String(total), fresh(narration));
  const level = files.length ? loudness(narration).input_i : -16;
  const effects = sounds.length ? path.join(work, "effects.wav") : null;
  if (effects) writeEffects(sounds, total, effects);
  const partial = `${mixed}.${process.pid}.partial.wav`;
  partials.push(fresh(partial));
  ffmpeg(...mixSound({ voice: narration, voiceGain: -16 - level, effects, music: music?.track, musicGain: music ? -16 - board.music.below - music.level : 0, seconds: total }, partial));
  fs.renameSync(partial, mixed);
  return { file: mixed, made: true };
}

/**
 * Transcribe the finished sound and compare it with the script. Scene by scene, because whisper makes up words when a long
 * file is cut in the middle of a sentence. off is the share of all letters that differ.
 */
function understood(file, scenes, lang) {
  let at = 0;
  const parts = scenes.flatMap(({ scene, time }) => {
    const from = at;
    at += time.frames / FPS;
    if (!time.sentences.length) return [];
    const part = path.join(work, `part-${scene.id}.wav`);
    const start = from + time.sentences[0].start - 0.25;
    ffmpeg("-ss", String(start), "-t", String(from + time.sentences.at(-1).end + 0.3 - start), "-i", file, "-vn", "-ac", "1", fresh(part));
    return [{ id: scene.id, part, meant: withoutStars(scene.say[lang].join(" ")) }];
  });
  const heard = listen(parts.map((p) => p.part), lang, work);
  const scored = parts.map((p, i) => ({ ...p, heard: heard[i], off: mismatch(p.meant, heard[i], lang) }));
  const letters = scored.reduce((n, p) => n + p.meant.length, 0);
  const unclear = scored.filter((p) => p.off > LIMIT);
  return { off: scored.reduce((n, p) => n + p.off * p.meant.length, 0) / letters, unclear: unclear.map((p) => `scene "${p.id}" heard as: ${p.heard}`) };
}

/** Bring a video to the target level. If one pass misses it, correct the rest, three passes at most. False if it is silent. */
function level(name, input, output) {
  if (!normalize(name, input, fresh(output))) { ffmpeg("-i", input, "-c:v", "copy", "-c:a", "aac", "-movflags", "+faststart", output); return false; }
  for (let pass = 2; pass <= 3; pass++) {
    const { input_i, input_tp } = loudness(output);
    if (Math.abs(input_i - TARGET.lufs) <= 1 && input_tp <= TARGET.peak) return true;
    console.log(`${name}: correcting the level, pass ${pass}`);
    const again = path.join(work, "level.mp4");
    fs.renameSync(output, again);
    ffmpeg("-i", again, "-c:v", "copy", "-af", `volume=${(TARGET.lufs - input_i).toFixed(2)}dB,alimiter=limit=0.8:level=false`, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  }
  return true;
}

async function render(id, options) {
  const began = Date.now();
  const times = [];
  const job = open(id, options);
  const { board, languages, platforms, style } = job;
  const profile = options.preview ? "preview" : "production";
  const ending = `${options.style ? `-${style}` : ""}${options.preview ? "-preview" : ""}`;
  const recordFile = path.join(results, `${id}-studio.json`);
  const record = readJson(recordFile) ?? {};
  const outputs = languages.flatMap((lang) => platforms.map((platform) => ({ lang, platform, name: `${id}.${lang}-${platform}${ending}` })));
  // A file that this command did not make, or that someone edited, is never replaced silently.
  for (const o of outputs) for (const [ext, key] of [[".mp4", o.name], [".srt", `${o.name}.srt`]]) {
    const file = path.join(results, `${o.name}${ext}`);
    if (fs.existsSync(file) && record[key] !== sha256File(file) && !options.replace) throw new Error(`${file} exists and was not made by this command, or was edited. Move it away, or use --replace`);
  }
  let music = board.music ? findTrack(folder("music"), board.music.track) : null;
  if (music) music = prepareMusic(music, { work, ffmpeg, probe, loudness });

  let since = Date.now();
  const spoken = await narrate(job);
  times.push(`narration: ${seconds(since)}`);
  const drawing = await startDrawing(board);
  const reviews = [];
  try {
    since = Date.now();
    await auditAll(drawing, job, spoken);
    times.push(`layout audit: ${seconds(since)}`);
    for (const { lang, platform, name } of outputs) {
      since = Date.now();
      const parts = [];
      const list = pieces(job, spoken, platform, lang);
      let drawn = 0;
      for (const piece of list) { const part = await drawing.video(piece, profile); parts.push(part.file); if (part.made) { drawn++; console.log(`${name}: drew "${piece.scene.id}", ${piece.index + 1} of ${piece.count}`); } }
      const frames = list.reduce((n, p) => n + p.time.frames, 0);
      const joined = path.join(work, "joined.txt");
      fs.writeFileSync(joined, parts.map((f) => `file '${f.replaceAll("'", "'\\''")}'`).join("\n"));
      const mix = sound(job, spoken[lang], lang, music);
      const raw = fresh(path.join(work, "raw.mov")); // keeps the sound uncompressed until the last step
      ffmpeg("-f", "concat", "-safe", "0", "-i", joined, "-i", mix.file, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "pcm_s16le", "-t", String(frames / FPS), raw);
      const output = path.join(results, `${name}.mp4`);
      const partial = path.join(results, `${name}.partial.mp4`);
      partials.push(partial);
      const silent = !level(name, raw, partial);

      let offset = 0;
      const lines = spoken[lang].scenes.flatMap(({ time }) => { const at = offset; offset += (time.frames / FPS) * 1000; return captionsOf(time.words, PLATFORMS[platform].maxChars).map((c) => ({ text: c.text, startMs: Math.round(at + c.startMs), endMs: Math.round(at + c.endMs) })); });
      const size = PLATFORMS[platform];
      const review = measure(partial, { width: size.width * PROFILES[profile].scale, height: size.height * PROFILES[profile].scale, fps: PROFILES[profile].fps, silent, seconds: frames / FPS, captions: lines,
        match: lines.length && ((file) => understood(file, spoken[lang].scenes, lang)) });
      // Frames of the finished file, from the last third of every scene.
      let start = 0;
      const stills = list.map((p, i) => { const still = path.join(work, `frame-${String(i).padStart(2, "0")}.jpg`); ffmpeg("-ss", String((start + p.time.frames * 0.8) / FPS), "-i", partial, "-frames:v", "1", "-q:v", "3", fresh(still)); start += p.time.frames; return still; });
      sheet(stills, path.join(results, `${name}.jpg`), size.tall);
      fs.renameSync(partial, output);
      const captions = path.join(results, `${name}.srt`);
      save(captions, serializeSrt({ lines: lines.map((p) => [{ text: p.text, startMs: p.startMs, endMs: p.endMs, timestampMs: null, confidence: null }]) }));
      save(recordFile, Object.assign(record, { [name]: sha256File(output), [`${name}.srt`]: sha256File(captions) }));
      reviews.push({ ...review, file: `${name}.mp4`, lang, platform, style, profile, scenesDrawn: drawn, scenes: list.length });
      times.push(`${name}: ${seconds(since)} for ${(frames / FPS).toFixed(0)}s of video, ${drawn} of ${list.length} scenes drawn`);
      console.log(`${name}: ${review.passed ? "passed every check" : `FAILED ${review.checks.filter((c) => !c.ok).map((c) => `${c.name} (${c.value})`).join(", ")}`}\n  ${output}`);
    }
  } finally { await drawing.stop(); }
  times.push(`everything: ${seconds(began)}`);

  const voices = languages.map((lang) => ({ lang, voice: `${board.voices[lang]?.provider} ${board.voices[lang]?.voice}`, sentences: spoken[lang].takes.length, again: spoken[lang].takes.filter((t) => t.tries > 1).length, different: spoken[lang].takes.filter((t) => t.off > LIMIT).map(({ text, heard, off }) => ({ text, heard, off })) }));
  // Reviews of other versions of this storyboard stay in the report. A judgment belongs to the exact file that was judged.
  const intact = (name = "") => { const file = path.join(results, name); return Boolean(name) && fs.existsSync(file) && record[name.replace(/\.mp4$/, "")] === sha256File(file); };
  const old = readJson(path.join(results, `${id}-report.json`));
  const files = [...(old?.files ?? []).filter((f) => !reviews.some((r) => r.file === f.file) && intact(f.file)), ...reviews];
  const judgments = (readJson(path.join(results, `${id}-judgment.json`)) ?? []).filter((j) => intact(j.file) && j.sha256 === record[j.file.replace(/\.mp4$/, "")]);
  save(path.join(results, `${id}-report.json`), { title: inLanguage(board.title, languages[0]), files, voices, times, judgments });
  save(path.join(results, `${id}-report.md`), describeReview(inLanguage(board.title, languages[0]), files, { voices, judgments, times }));
  console.log(`Report: ${path.join(results, `${id}-report.md`)}\n${times.join("\n")}`);
  if (reviews.some((r) => !r.passed)) process.exitCode = 2;
}

function review(target) {
  const file = path.join(results, target ?? "");
  if (!target || path.basename(target) !== target || !fs.existsSync(file)) throw new Error(`"${target}" is not a file in ${results}`);
  const result = measure(file);
  console.log(describeReview(target, [result]));
  if (!result.passed) process.exitCode = 2;
}

const STARTER = (style) => ({
  version: 1, style, title: { en: "My first studio video", vi: "Video đầu tiên" }, label: "demo",
  voices: { en: { provider: "magpie", voice: "John", speed: 1 }, vi: { provider: "magpie", voice: "John", speed: 1 } },
  music: { track: "calm", below: 18 }, sfx: true,
  sources: [{ id: "docs", where: "https://kubernetes.io/docs/concepts/workloads/pods/" }],
  scenes: [
    { id: "hook", kind: "title", from: ["docs"], say: { en: ["A *pod* is the smallest thing Kubernetes runs."], vi: ["*Pod* là đơn vị nhỏ nhất mà Kubernetes chạy."] }, lines: [{ en: "What is a *pod?*", vi: "*Pod* là gì?" }] },
    { id: "look", kind: "terminals", from: ["docs"], say: { en: ["One command shows the pods you have."], vi: ["Một lệnh là thấy các pod đang có."] }, windows: [{ title: "Terminal", lines: [{ cmd: "kubectl get pods", on: 1 }] }] },
  ],
});
function create(id, { style = "modern-tech" }) {
  if (!id || id !== videoName(id)) throw new Error(`"${id}" is not a storyboard name. Use letters, digits, - and _`);
  if (!Object.hasOwn(STYLES, style)) throw new Error(`--style must be ${Object.keys(STYLES).join(", ")}`);
  const file = path.join(folder("projects"), `${id}.json`);
  if (fs.existsSync(file)) throw new Error(`${file} exists`);
  fs.mkdirSync(folder("projects"), { recursive: true });
  save(file, STARTER(style));
  console.log(`${file}\nEdit it (fields: docs/studio.md), then: node scripts/studio.mjs check ${id}`);
}

const choices = ["platform", "lang", "style"];
const commands = {
  new: [create, ["style"]], check: [check, choices], render: [render, [...choices, "preview", "replace"]], review: [review, []],
  analyze: [(name) => analyzeRecording(results, name), []],
};
try {
  const { values, positionals: [command, target, ...extra] } = parseArgs({ allowPositionals: true, options: { platform: { type: "string" }, lang: { type: "string" }, style: { type: "string" }, preview: { type: "boolean" }, replace: { type: "boolean" } } });
  const [action, allowed] = Object.hasOwn(commands, command ?? "") ? commands[command] : [];
  if (!action || !target || extra.length) throw new Error("usage: studio.mjs new <id> [--style] | check <id> [--platform] [--lang] [--style] | render <id> [--platform] [--lang] [--style] [--preview] [--replace] | review <file in results/> | analyze <name>");
  const unknown = Object.keys(values).find((v) => !allowed.includes(v));
  if (unknown) throw new Error(`${command} does not take --${unknown}`);
  await action(target, values);
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
