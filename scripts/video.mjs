// Media lives in ~/Documents/video-maker (override: VIDEO_MAKER_MEDIA), outside this public repo.
// propose <file in raw/> [--lang en|vi]  -> results/<name>-{input.mp4,edit.json,captions.json,timeline.md,contact.jpg}
// render <name>                       -> results/<name>-{landscape.mp4,portrait.mp4,subtitles.srt}
// studio <name>                       -> preview and tweak in Remotion Studio
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serializeSrt, createTikTokStyleCaptions } from "@remotion/captions";
import { keepsFromSilences, remapCaptions } from "../src/timeline.js";

const root = path.resolve(import.meta.dirname, "..");
const FFMPEG = process.env.FFMPEG_DIR ?? "/opt/homebrew/opt/ffmpeg-full/bin";
const MODEL = process.env.WHISPER_MODEL ?? path.join(os.homedir(), ".cache/whisper.cpp/ggml-large-v3-turbo.bin");
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).toString();
const json = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const save = (f, v) => fs.writeFileSync(f, typeof v === "string" ? v : JSON.stringify(v, null, 2) + "\n");

const [command, target, ...rest] = process.argv.slice(2);
if (!["propose", "render", "studio"].includes(command) || !target) {
  console.error("usage: video.mjs propose <file in raw/> [--lang en|vi] | render <name> | studio <name>");
  process.exit(1);
}
const name = path.parse(target).name.replace(/[^\p{L}\p{N}_-]+/gu, "-");
const library = process.env.VIDEO_MAKER_MEDIA ?? path.join(os.homedir(), "Documents/video-maker");
const out = (file) => path.join(library, "results", `${name}-${file}`); // results/ stays flat
const work = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-"));
process.on("exit", () => fs.rmSync(work, { recursive: true, force: true }));

if (command === "propose") {
  const input = path.resolve(library, "raw", target); // an absolute path also works
  const lang = rest[0] === "--lang" ? rest[1] : "en";
  if (fs.existsSync(out("edit.json"))) throw new Error(`${out("edit.json")} exists; delete it to propose again`);
  fs.mkdirSync(path.join(library, "results"), { recursive: true });
  // Constant 30 fps H.264 working copy (screen recorders write variable frame rate). The original is only read.
  run(`${FFMPEG}/ffmpeg`, ["-y", "-i", input, "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264",
    "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", out("input.mp4")]);
  const probe = JSON.parse(run(`${FFMPEG}/ffprobe`, ["-v", "error", "-show_streams", "-show_format", "-of", "json", out("input.mp4")]));
  const v = probe.streams.find((s) => s.codec_type === "video");
  const duration = Number(probe.format.duration);
  const hasAudio = probe.streams.some((s) => s.codec_type === "audio");

  let captions = [];
  let silences = [];
  if (hasAudio) {
    const wav = path.join(work, "audio.wav");
    run(`${FFMPEG}/ffmpeg`, ["-y", "-i", input, "-ar", "16000", "-ac", "1", wav]);
    const log = spawnSync(`${FFMPEG}/ffmpeg`, ["-i", wav, "-af", "silencedetect=noise=-35dB:d=1.2", "-f", "null", "-"], { encoding: "utf8" }).stderr;
    const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1]));
    const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
    silences = starts.map((s, i) => [s, ends[i] ?? duration]);
    // One pass per kept part: across a pause whisper stamps words inside the silence, and the cut then drops them.
    const list = path.join(root, "languages", `${lang === "en" ? "eng" : lang}.txt`); // names whisper tends to mishear
    const terms = fs.existsSync(list) ? ["--prompt", fs.readFileSync(list, "utf8").trim()] : [];
    for (const [from, to] of keepsFromSilences(silences, duration)) {
      const part = path.join(work, "part.wav");
      run(`${FFMPEG}/ffmpeg`, ["-y", "-ss", String(from), "-to", String(to), "-i", wav, part]);
      run("whisper-cli", ["-m", MODEL, "-f", part, "-l", lang, ...terms, "-ml", "1", "-sow", "-oj", "-of", path.join(work, "words")]);
      const at = (ms) => Math.round(from * 1000 + Math.min(ms, (to - from) * 1000));
      captions.push(...json(path.join(work, "words.json")).transcription
        .filter((s) => s.text.trim() && !/^\s*\[.*\]\s*$/.test(s.text))
        .map((s) => ({ text: s.text, startMs: at(s.offsets.from), endMs: at(s.offsets.to), timestampMs: null, confidence: null })));
    }
  }
  const keeps = keepsFromSilences(silences, duration);
  save(out("captions.json"), captions);
  save(out("edit.json"), { video: "input.mp4", source: { width: v.width, height: v.height }, keeps, zooms: [], portraitFocus: [0.5, 0.5] });
  run(`${FFMPEG}/ffmpeg`, ["-y", "-i", input, "-vf", `fps=1/${Math.max(1, duration / 12)},scale=640:-2,drawtext=text='%{pts\\:hms}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black,tile=3x4`, "-frames:v", "1", out("contact.jpg")]);
  const text = createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds: 2500 }).pages
    .map((p) => `- ${(p.startMs / 1000).toFixed(1)}s ${p.text.trim()}`).join("\n");
  save(out("timeline.md"), `# ${name}: proposed edit (approve before rendering)\n\nSource ${duration.toFixed(1)}s, ${v.width}x${v.height}.\n\n## Keep\n${keeps.map(([a, b]) => `- ${a}s to ${b}s`).join("\n")}\n\n## Zooms\nNone yet. Add to ${name}-edit.json as {"start","end","x","y","scale"}: seconds in the source, x and y from 0 to 1.\n\n## Narration (source time)\n${text}\n`);
  console.log(`Proposed: ${out("timeline.md")}`);
} else {
  const edit = json(out("edit.json"));
  const captions = json(out("captions.json"));
  const props = path.join(work, "props.json");
  save(props, { ...edit, captions });
  // Remotion copies the whole public dir, so it gets only the working copy.
  const media = path.join(work, "public");
  fs.mkdirSync(media);
  fs.copyFileSync(out("input.mp4"), path.join(media, edit.video), fs.constants.COPYFILE_FICLONE);
  const remotion = (args) => execFileSync(path.join(root, "node_modules/.bin/remotion"), [...args, `--public-dir=${media}`, `--props=${props}`], { cwd: root, stdio: "inherit" });
  if (command === "studio") remotion(["studio", "src/index.tsx"]);
  else {
    save(out("subtitles.srt"), serializeSrt({
      lines: createTikTokStyleCaptions({ captions: remapCaptions(captions, edit.keeps), combineTokensWithinMilliseconds: 2500 }).pages
        .map((p) => [{ text: p.text.trim(), startMs: p.startMs, endMs: p.tokens.at(-1).toMs, timestampMs: null, confidence: null }]),
    }));
    for (const id of ["Landscape", "Portrait"]) remotion(["render", "src/index.tsx", id, out(`${id.toLowerCase()}.mp4`)]);
  }
}
