// doctor                       -> checks that everything needed is installed
// Media lives in ~/Documents/video-maker (override: VIDEO_MAKER_MEDIA), outside this public repo. Files in raw/ are only read.
// propose <file in raw/> [--lang en|vi] [--replace]  -> results/<name>-{input.mp4,captions.json,edit.json,timeline.md,contact.jpg,privacy-*.jpg}
// check <name>                 -> validates the plan and renders still frames: results/<name>-{review.md,check-landscape.jpg,check-portrait.jpg}
// approve <name>               -> a person confirms the checked plan at a terminal: results/<name>-approval.json
// render <name> [--replace]    -> results/<name>-{landscape,portrait}.{mp4,srt}, only for an approved, unchanged plan
// music                        -> adds the built-in tracks to music/ and lists the library
// voices [--lang en|vi]        -> lists narration voices
// preview --lang en|vi [--provider say|piper] [--voice V] [--speed N] [--save]  -> a short sample, --save keeps the choice
// localize <name> --lang en|vi [--replace] -> results/<name>.<lang>-script.json, to translate
// check, approve, render <name> --lang en|vi -> the same steps for that language version, with its own approval
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { serializeSrt } from "@remotion/captions";
import { PROFILES } from "../src/profiles.js";
import { captionPages, FORMATS, FPS, intersectRanges, keepsFromSilences, outputFrame, remapCaptions, timeWords, totalFrames } from "../src/timeline.js";
import { describePlan, openPrivacyIssues, parsePlan } from "../src/plan.js";
import { doctor } from "./doctor.mjs";
import { DEFAULT_VOICE, findTrack, finish, fitNarration, narrationArgs, PIPER_VOICES, prepareMusic, readCatalog, SAY_LICENSE, speak, voiceShape } from "./audio.mjs";
import { LANGUAGE_NAMES, lostTerms, parseScript, scriptSkeleton, spreadWords } from "./localize.mjs";
import { makeMusic } from "./make-music.mjs";
import { approvalBlocker, approvalHash, audioNotes, fresh, lock, outputState, rawFile, readJson, save, sha256, sha256File, videoName } from "./media.mjs";

const root = path.resolve(import.meta.dirname, "..");
const FFMPEG = process.env.FFMPEG_DIR ?? "/opt/homebrew/opt/ffmpeg-full/bin";
const MODEL = process.env.WHISPER_MODEL ?? path.join(os.homedir(), ".cache/whisper.cpp/ggml-large-v3-turbo.bin");
const LANGUAGES = { en: "eng.txt", vi: "vi.txt" }; // names whisper tends to mishear
const library = path.resolve(process.env.VIDEO_MAKER_MEDIA ?? path.join(os.homedir(), "Documents/video-maker"));
const results = path.join(library, "results"); // stays flat
const musicDir = path.join(library, "music");
const voicesFile = path.join(library, "voices.json"); // the reusable voice choice for each language
const work = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-"));
const partials = []; // the lock and half-written results, removed however this run ends, the lock last
process.on("exit", () => [work, ...partials.toReversed()].forEach((f) => fs.rmSync(f, { recursive: true, force: true })));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1)); // so that the cleanup above runs

function run(cmd, args, stdio = ["ignore", "pipe", "pipe"]) {
  try {
    return execFileSync(cmd, args, { cwd: root, stdio, maxBuffer: 1 << 28 })?.toString();
  } catch (e) {
    const why = e.code === "ENOENT" ? "it is not installed. Run: npm run doctor" : (e.stderr?.toString().trim().split("\n").slice(-6).join("\n") || e.message);
    throw new Error(`${path.basename(cmd)} failed: ${why}`);
  }
}
const ffmpeg = (...args) => run(`${FFMPEG}/ffmpeg`, ["-y", ...args]);
/** Run an analysis filter and return ffmpeg's log, which is where the filter reports. */
function analyse(args) {
  const { status, stderr, error } = spawnSync(`${FFMPEG}/ffmpeg`, [...args, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (error || status !== 0) throw new Error(`ffmpeg analysis failed: ${error?.message ?? stderr.slice(-2000)}`);
  return stderr;
}
const TARGET = "loudnorm=I=-14:TP=-1.5:LRA=11"; // the usual level for online video; YouTube publishes no exact number
/** Loudness of a file's sound, or null without an audio track. Silence measures -Infinity. */
function loudness(file) {
  if (!probe(file, false).hasAudio) return null;
  const log = analyse(["-i", file, "-vn", "-af", `${TARGET}:print_format=json`]);
  const values = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === "-inf" ? -Infinity : Number(v)]));
}
/** Bring a rendered video to the target level without touching its picture. */
function normalize(id, file, output) {
  const m = loudness(file);
  if (!m || !(m.input_i > -70)) { console.log(`${id}: no sound to level`); return false; }
  ffmpeg("-i", file, "-c:v", "copy", "-af", `${TARGET}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
    "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  const after = loudness(output);
  console.log(`${id}: sound went from ${m.input_i} to ${after.input_i} LUFS, peak ${after.input_tp} dBTP`);
  if (Math.abs(after.input_i + 14) > 1 || after.input_tp > -1) console.log(`${id}: note: that is outside the target of -14 LUFS and -1 dBTP, so listen to it`);
  return true;
}
const rangesIn = (log, kind, duration) => {
  const times = (edge) => [...log.matchAll(new RegExp(`${kind}_${edge}: (-?[\\d.]+)`, "g"))].map((m) => Number(m[1]));
  const ends = times("end");
  return times("start").map((s, i) => [Math.max(0, s), ends[i] ?? duration]);
};
function probe(file, needsVideo = true) {
  const { streams, format } = JSON.parse(run(`${FFMPEG}/ffprobe`, ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  const v = streams.find((s) => s.codec_type === "video");
  if (!v && needsVideo) throw new Error(`${file} has no video`);
  return { width: v?.width, height: v?.height, duration: Number(v?.duration ?? format.duration), frames: Number(v?.nb_frames), hasAudio: streams.some((s) => s.codec_type === "audio") };
}

function transcribe(input, lang, silences, pauses, duration) {
  const wav = path.join(work, "audio.wav");
  ffmpeg("-i", input, "-ar", "16000", "-ac", "1", wav);
  const terms = ["--prompt", fs.readFileSync(path.join(root, "languages", LANGUAGES[lang]), "utf8").trim()];
  const preset = path.basename(MODEL, ".bin").replace(/^ggml-/, "").replace(/-q\d.*$/, "").replaceAll("-", "."); // whisper's name for word timing
  // One pass per spoken part: across a pause whisper stamps words inside the silence, and the cut then drops them.
  return keepsFromSilences(silences, duration).flatMap(([from, to]) => {
    const part = path.join(work, "part.wav");
    ffmpeg("-ss", String(from), "-to", String(to), "-i", wav, part);
    fs.rmSync(path.join(work, "words.json"), { force: true });
    run("whisper-cli", ["-m", MODEL, "-f", part, "-l", lang, ...terms, "-ml", "1", "-sow", "-ojf", "-nfa", "-dtw", preset, "-of", path.join(work, "words")]);
    const heard = (s) => {
      const spoken = s.tokens.filter((k) => k.t_dtw >= 0 && /[\p{L}\p{N}]/u.test(k.text)).at(-1);
      return from + Math.min(spoken ? spoken.t_dtw / 100 : s.offsets.to / 1000, to - from);
    };
    const inside = pauses.flatMap((p) => intersectRanges([p], [[from, to]]));
    return timeWords(readJson(path.join(work, "words.json")).transcription
      .filter((s) => s.text.trim() && !/^\s*\[.*\]\s*$/.test(s.text))
      .map((s) => ({ text: s.text, heard: heard(s) })), inside, from);
  });
}

function propose(target, { lang = "en", replace = false }) {
  if (!Object.hasOwn(LANGUAGES, lang)) throw new Error(`--lang must be ${Object.keys(LANGUAGES).join(" or ")}, not "${lang}"`);
  const input = rawFile(library, target);
  const name = videoName(target);
  const out = (file) => path.join(results, `${name}-${file}`);
  fs.mkdirSync(results, { recursive: true });
  partials.push(lock(out("lock")));
  const source = sha256File(input);
  let job = readJson(out("job.json"));
  const sameJob = job?.source === source && job.lang === lang;
  const existing = ["edit.json", "captions.json", "input.mp4"].filter((f) => fs.existsSync(out(f)));
  if (!replace && existing.includes("edit.json")) throw new Error(`${out("edit.json")} exists. Edit that plan, or use --replace to start again (the old plan is kept as a backup)`);
  if (!replace && existing.length && !sameJob) throw new Error(`${name}-${existing[0]} in results/ belongs to another recording or language. Rename the recording, or use --replace`);
  if (replace) {
    const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 17);
    for (const f of ["edit", "captions"]) if (fs.existsSync(out(`${f}.json`))) fs.renameSync(out(`${f}.json`), out(`${f}-backup-${stamp}.json`));
  }
  if (!sameJob) save(out("job.json"), job = { source, lang });

  // Constant 30 fps H.264 working copy (screen recorders write variable frame rate).
  if (!job.input || !fs.existsSync(out("input.mp4")) || sha256File(out("input.mp4")) !== job.input) {
    console.log("1/4 Making the working copy");
    partials.push(fresh(out("input.partial.mp4")));
    ffmpeg("-i", input, "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264",
      "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", out("input.partial.mp4"));
    save(out("job.json"), job = { ...job, input: sha256File(out("input.partial.mp4")) });
    fs.renameSync(out("input.partial.mp4"), out("input.mp4"));
  } else console.log("1/4 Working copy is up to date");
  const { width, height, duration, hasAudio } = probe(out("input.mp4"));

  console.log("2/4 Looking for silence and stillness");
  const level = loudness(input);
  // Relative to the speech, so that a quiet microphone is not mistaken for silence.
  const noise = level?.input_i > -70 ? Math.max(-60, Math.min(-35, level.input_i - 20)) : -35;
  const pauses = hasAudio ? rangesIn(analyse(["-i", input, "-vn", "-af", `silencedetect=noise=${noise}dB:d=0.25`]), "silence", duration) : [];
  const silences = pauses.filter(([a, b]) => b - a >= 1.2);
  // Cut a silence only where the picture is also still: quiet typing or a running command is content.
  // -100 dB notices a single typed character. A recording with noise in it is then kept, never lost.
  const still = silences.length ? rangesIn(analyse(["-i", input, "-an", "-vf", "fps=30,freezedetect=n=-100dB:d=1.2"]), "lavfi.freezedetect.freeze", duration) : [];
  const keeps = keepsFromSilences(intersectRanges(silences, still, 1.2), duration);
  if (!keeps.length) throw new Error(`${target} is silent and its picture never changes, so there is nothing to edit`);

  let captions = readJson(out("captions.json"));
  if (captions) console.log("3/4 Transcript is up to date");
  else {
    console.log("3/4 Transcribing");
    save(out("captions.json"), captions = hasAudio ? transcribe(input, lang, silences, pauses, duration) : []);
  }

  console.log("4/4 Making the review sheets");
  const stamp = "drawtext=text='%{pts\\:hms}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black";
  ffmpeg("-i", input, "-vf", `fps=1/${Math.max(1, duration / 12)},scale=640:-2,${stamp},tile=3x4`, "-frames:v", "1", fresh(out("contact.jpg")));
  const sheets = () => fs.readdirSync(results).filter((f) => f.startsWith(`${name}-privacy-`) && /^\d+\.jpg$/.test(f.slice(`${name}-privacy-`.length)));
  for (const f of sheets()) fs.rmSync(path.join(results, f));
  // A frame every 5 s, and one whenever the screen changes (at most one per second).
  ffmpeg("-i", out("input.mp4"), "-vf", `select='isnan(prev_selected_t)+gte(t-prev_selected_t,5)+gt(scene,0.01)*gte(t-prev_selected_t,1)',scale=1280:-2,${stamp},tile=2x3`,
    "-fps_mode", "vfr", "-q:v", "3", out("privacy-%03d.jpg"));

  const plan = {
    version: 2,
    profile: "ai-tools",
    source: { file: target, sha256: source, width, height, duration },
    privacy: { reviewed: false, findings: [], redactions: [] },
    landscape: { keeps, zooms: [], highlights: [], steps: [] },
    portrait: null,
  };
  const notes = audioNotes(level);
  for (const n of notes) console.log(`Note: ${n}`);
  parsePlan(plan, captions, { width, height, duration });
  const quiet = silences.flatMap((s) => intersectRanges([s], keeps, 1.2));
  save(out("timeline.md"), `${describePlan(name, plan)}\n## Sound\n\n${notes.map((n) => `- ${n}`).join("\n") || "No problems found."}\n\n## Silent parts that were kept\n\nThe picture changes there. Cut the ones that only show waiting. Speech this quiet is not in the transcript.\n\n${quiet.map(([a, b]) => `- ${a.toFixed(1)}s to ${b.toFixed(1)}s`).join("\n") || "None."}\n${narration(captions)}`);
  save(out("edit.json"), plan); // last: its presence means the proposal is complete
  console.log(`Proposed: ${out("timeline.md")}\nPrivacy sheets to look through: ${sheets().length}`);
}

const narration = (captions, note = "source time") => `\n## Narration (${note})\n\n${captionPages(captions, 80).map((p) => `- ${(p.startMs / 1000).toFixed(1)}s ${p.text}`).join("\n") || "None."}\n`;

// A language version has a dot in its file names, which no video name can have, so it cannot hit another video's files.
const versionFiles = (name, lang) => (file) => path.join(results, `${name}${lang ? `.${lang}` : ""}-${file}`);
const readVoices = () => readJson(voicesFile) ?? {};
const projectTerms = (lang) => fs.readFileSync(path.join(root, "languages", LANGUAGES[lang]), "utf8").split(",").map((t) => t.trim()).filter(Boolean);
const srcHashes = () => fs.readdirSync(path.join(root, "src")).sort().map((f) => sha256File(path.join(root, "src", f))).join();

/** Speak every segment of one video and join them into one track. Returns the fitted segments. */
function narrate(voice, segments, total, output) {
  const files = segments.map((s, i) => {
    const file = path.join(work, `segment-${String(i).padStart(4, "0")}.wav`);
    speak(voice, s.text, fresh(file), { ffmpeg, work });
    return file;
  });
  const { fitted, tooLong } = fitNarration(segments, files.map((f) => probe(f, false).duration), voice.speed, total);
  if (tooLong.length) throw new Error(`the narration does not fit the video:\n${tooLong.map((s) => `  - ${s}`).join("\n")}`);
  if (fitted.length) ffmpeg(...narrationArgs(files, fitted, total, fresh(output)));
  else ffmpeg("-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", String(total), fresh(output));
  return fitted;
}

/**
 * Read, verify and validate a proposal. Later steps use only what was hashed here, never the files again.
 * With lang, the captions, step titles and narration come from that language's script. check passes speakNow to
 * make the narration; approve and render only read the narration that check made and that the person heard.
 */
function load(name, { lang, speakNow = false } = {}) {
  if (name !== videoName(name)) throw new Error(`"${name}" is not a video name. Use the recording's name without its extension`);
  if (lang && !Object.hasOwn(LANGUAGES, lang)) throw new Error(`--lang must be ${Object.keys(LANGUAGES).join(" or ")}, not "${lang}"`);
  const out = (file) => path.join(results, `${name}-${file}`);
  const mine = versionFiles(name, lang);
  for (const file of [out("edit.json"), out("captions.json"), out("input.mp4"), ...(lang ? [mine("script.json")] : [])]) {
    if (!fs.existsSync(file)) throw new Error(`${file} is missing. Run ${file.endsWith("script.json") ? "localize" : "propose"} first`);
  }
  partials.push(lock(out("lock")));
  if (speakNow) fs.rmSync(mine("check.json"), { force: true }); // an interrupted check does not count
  const parse = (file) => {
    const text = fs.readFileSync(file, "utf8");
    try { return { value: JSON.parse(text), hash: sha256(text) }; } catch (e) { throw new Error(`${file} is not valid JSON: ${e.message}`); }
  };
  const edit = parse(out("edit.json"));
  const transcript = parse(out("captions.json"));
  // Remotion copies the whole public dir, so it gets only the working copy.
  const media = path.join(work, "public");
  fs.mkdirSync(media);
  const input = path.join(media, "input.mp4");
  fs.copyFileSync(out("input.mp4"), input, fs.constants.COPYFILE_FICLONE);
  const { plan, captions } = parsePlan(edit.value, transcript.value, probe(input));
  if (sha256File(rawFile(library, plan.source.file)) !== plan.source.sha256) throw new Error(`${plan.source.file} is not the recording this plan was made from`);
  const working = sha256File(input);
  const job = readJson(out("job.json"));
  if (job?.input !== working || job.source !== plan.source.sha256) throw new Error(`${out("input.mp4")} is not the working copy that propose made. Run propose again with --replace`);

  const extra = [];
  // Sound that ends up in the video is copied first, so that what is hashed is what gets mixed.
  const snapshot = (file) => {
    const copy = path.join(work, `copy-${path.basename(file)}`);
    fs.copyFileSync(file, fresh(copy), fs.constants.COPYFILE_FICLONE);
    return copy;
  };
  let music = plan.music && findTrack(musicDir, plan.music.track);
  if (music) {
    music = { ...music, path: snapshot(music.path) };
    extra.push("music", sha256File(music.path), JSON.stringify([music.loop, music.license]));
    music = prepareMusic(music, { work, ffmpeg, probe, loudness });
  }
  const script = lang && parse(mine("script.json"));
  const localized = script && parseScript(script.value, { plan, captions, language: lang });
  const dubbed = localized && localized.voice.provider !== "original";
  if (localized) extra.push("language", lang, script.hash);
  const formats = Object.keys(FORMATS).filter((id) => plan[id]).map((id) => {
    let { keeps, zooms, highlights, steps, focus = [] } = plan[id];
    let shown = remapCaptions(plan[id].captions ?? captions, keeps);
    let narration, audio; // the file the person listens to, and its copy that gets mixed
    if (localized) {
      let segments = localized[id].segments;
      steps = steps.map((s, i) => ({ ...s, title: localized[id].steps[i].text }));
      if (dubbed) {
        narration = mine(`${id}-narration.wav`);
        const timing = mine(`${id}-narration.json`);
        if (speakNow) {
          console.log(`${id}: speaking ${segments.length} segments with ${localized.voice.voice}`);
          save(timing, narrate(localized.voice, segments, +(totalFrames(keeps) / FPS).toFixed(3), narration));
        }
        if (!fs.existsSync(narration) || !fs.existsSync(timing)) throw new Error(`the ${LANGUAGE_NAMES[lang]} narration is missing. Run check ${name} --lang ${lang}`);
        audio = snapshot(narration);
        const times = snapshot(timing);
        segments = readJson(times); // captions follow the voice
        extra.push(sha256File(audio), sha256File(times));
      }
      shown = spreadWords(segments);
    }
    return { id, key: lang ? `${lang}-${id}` : id, ...plan[id], steps, shown, narration, audio, props: path.join(work, `${id}.json`), values: { profile: plan.profile, highlights, steps, source: { width: plan.source.width, height: plan.source.height }, keeps, zooms, focus, redactions: plan.privacy.redactions, captions: shown } };
  });
  for (const f of formats) save(f.props, f.values);
  if (music || dubbed) extra.push("audio code", sha256File(path.join(root, "scripts/audio.mjs")));
  const hash = approvalHash({ source: plan.source.sha256, input: working, edit: edit.hash, captions: transcript.hash, template: srcHashes(), extra });
  let bundled;
  /** Run a Remotion command on one composition, bundling the template once. */
  const remotion = (command, format, file, ...args) => {
    if (!bundled) {
      bundled = path.join(work, "bundle");
      run(path.join(root, "node_modules/.bin/remotion"), ["bundle", "src/index.tsx", `--out-dir=${bundled}`, `--public-dir=${media}`]);
    }
    run(path.join(root, "node_modules/.bin/remotion"), [command, bundled, format.id, file, `--props=${format.props}`, ...args], command === "render" ? "inherit" : undefined);
  };
  return { name, lang, out, mine, plan, captions, localized, music, hash, formats, remotion };
}

const sheetHashes = (mine, formats) => [mine("review.md"), ...formats.map((f) => mine(`check-${f.id}.jpg`))].map((f) => (fs.existsSync(f) ? sha256File(f) : "missing")).join();

/** The translation beside the original, so a person can compare them before approving. */
function describeScript(name, localized, formats) {
  const { voice, language } = localized;
  const spoken = voice.provider === "original" ? "The recording's own sound, with translated subtitles." : `AI narration: ${voice.provider} voice "${voice.voice}" at ${voice.speed}x.${voice.provider === "say" ? ` ${SAY_LICENSE}` : ""}`;
  return `# ${name}: ${LANGUAGE_NAMES[language]} version (approve before rendering)\n\n${spoken}\n${formats.map((f) => {
    const lost = lostTerms(localized[f.id].segments, projectTerms(language));
    return `\n## ${f.id}\n\n${f.narration ? `Listen to ${f.narration}\n\n` : ""}`
      + `${lost.length ? `### Check these technical terms\n${lost.map((s) => `- ${s}`).join("\n")}\n\n` : ""}`
      + `### Step headers\n${localized[f.id].steps.map((t, i) => `- ${f.steps[i].start}s: "${t.source}" -> "${t.text}"`).join("\n") || "None."}\n\n`
      + `### Text\n${localized[f.id].segments.map((s) => `- ${s.start}s "${s.source}" -> "${s.text}"`).join("\n") || "None."}\n`;
  }).join("")}`;
}

function check(name, { lang } = {}) {
  const { out, mine, plan, captions, localized, hash, formats, remotion } = load(name, { lang, speakNow: true });
  save(mine("review.md"), localized ? `${describeScript(name, localized, formats)}\n---\n\n${describePlan(name, plan)}` : describePlan(name, plan) + narration(captions)
    + formats.filter((f) => plan[f.id].captions).map((f) => narration(plan[f.id].captions, `${f.id} only`)).join(""));
  for (const f of formats) {
    // The middle of every kept part, focus area, zoom, highlight, step, hidden area and finding, and just outside each hidden area.
    const edges = plan.privacy.redactions.flatMap((r) => [[r.start - 0.2, r.start - 0.1], [r.end + 0.1, r.end + 0.2]]);
    const moments = [...f.keeps, ...edges, ...[...(f.focus ?? []), ...f.zooms, ...f.highlights, ...f.steps, ...plan.privacy.redactions, ...plan.privacy.findings].map((r) => [r.start, r.end])];
    const frames = [...new Set(moments.map((m) => outputFrame(m, f.keeps)).filter((n) => n !== null))].sort((a, b) => a - b);
    console.log(`${f.id}: making ${frames.length} still frames`);
    frames.forEach((n, i) => remotion("still", f, path.join(work, `${f.id}-${String(i).padStart(3, "0")}.png`), `--frame=${n}`));
    const columns = Math.min(frames.length, f.id === "portrait" ? 4 : 2);
    ffmpeg("-i", path.join(work, `${f.id}-%03d.png`), "-vf", `scale=${f.id === "portrait" ? 540 : 960}:-2,tile=${columns}x${Math.ceil(frames.length / columns)}:padding=12:color=gray`, "-frames:v", "1", "-q:v", "2", fresh(mine(`check-${f.id}.jpg`)));
  }
  save(mine("check.json"), { hash, sheets: sheetHashes(mine, formats) });
  const open = openPrivacyIssues(plan);
  console.log(`The plan is valid. Look at ${formats.map((f) => mine(`check-${f.id}.jpg`)).join(" and ")}`);
  if (localized) {
    console.log(`Read ${mine("review.md")}${formats.some((f) => f.narration) ? ` and listen to ${formats.map((f) => f.narration).join(" and ")}` : ""}`);
    if (localized.voice.provider === "say") console.log(`Note: ${SAY_LICENSE}`);
    for (const f of formats) for (const t of lostTerms(localized[f.id].segments, projectTerms(lang))) console.log(`Note: ${f.id} ${t}`);
  }
  if (!plan.portrait) console.log("Note: no portrait short is planned, so only the landscape video will be made.");
  if (formats.some((f) => f.id === "portrait" && !f.focus.length)) console.log("Note: portrait has no focus areas, so the whole screen is shown small.");
  console.log(open.length ? `Not ready for approval:\n${open.map((s) => `  - ${s}`).join("\n")}` : `Ready for approval by a person: approve ${name}${lang ? ` --lang ${lang}` : ""}`);
}

async function approve(name, { lang } = {}) {
  const blocked = approvalBlocker(process.env, process.stdin, process.stdout);
  if (blocked) throw new Error(blocked);
  const { mine, plan, localized, hash, formats } = load(name, { lang });
  const open = openPrivacyIssues(plan);
  if (open.length) throw new Error(`the privacy review is not finished:\n${open.map((s) => `  - ${s}`).join("\n")}`);
  const checked = readJson(mine("check.json"));
  if (checked?.hash !== hash || checked.sheets !== sheetHashes(mine, formats)) throw new Error("the plan or its check frames changed since the last check. Run check again and look at the new frames");
  console.log(`${localized ? describeScript(name, localized, formats) : describePlan(name, plan)}\nFrames: ${formats.map((f) => mine(`check-${f.id}.jpg`)).join("\n        ")}\nNarration: ${mine("review.md")}\n`);
  const phrase = `approve ${hash.slice(0, 8)}`;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(`Approving confirms that you looked at these frames and that nothing confidential is visible or spoken.\nType "${phrase}" to approve: `);
  terminal.close();
  if (answer.trim() !== phrase) throw new Error("not approved");
  save(mine("approval.json"), { hash, approvedAt: new Date().toISOString() });
  console.log("Approved. Any change to the recording, plan, captions or video template cancels this approval.");
}

function render(name, { lang, replace = false }) {
  const { out, mine, plan, music, hash, formats, remotion } = load(name, { lang });
  const approval = readJson(mine("approval.json"));
  if (!approval) throw new Error("this plan is not approved. A person has to run approve first");
  if (approval.hash !== hash) throw new Error("the recording, plan, captions or video template changed after approval. Run check, then a person has to approve again");
  let records = readJson(out("renders.json")) ?? {};
  const jobs = formats.map((f) => {
    const files = { mp4: mine(`${f.id}.mp4`), srt: mine(`${f.id}.srt`) };
    return { f, files, state: outputState(files, records[f.key], hash) };
  });
  const blocked = jobs.filter((j) => j.state === "blocked").map((j) => j.f.key);
  if (blocked.length && !replace) throw new Error(`${blocked.join(" and ")} output already exists and is not from this approval, or was edited. Move it away, or use --replace`);
  for (const { f, files, state } of jobs) {
    if (state === "skip") { console.log(`${f.key}: already finished`); continue; }
    f.partial = (label) => mine(`${f.id}.${label}.partial.mp4`);
    const partial = { mp4: mine(`${f.id}.partial.mp4`), srt: mine(`${f.id}.partial.srt`), raw: f.partial("raw") };
    partials.push(...Object.values(partial).map(fresh));
    save(partial.srt, serializeSrt({
      lines: captionPages(f.shown, PROFILES[plan.profile].captions[f.id].maxChars).map((p) => [{ text: p.text, startMs: p.startMs, endMs: p.endMs, timestampMs: null, confidence: null }]),
    }));
    console.log(`${f.key}: rendering ${(totalFrames(f.keeps) / FPS).toFixed(0)}s of video`);
    remotion("render", f, partial.raw);
    const step = (label) => { const file = f.partial(label); partials.push(fresh(file)); return file; };
    fs.renameSync(finish({ key: f.key, narration: f.audio }, partial.raw, { music, below: plan.music?.below, step, ffmpeg, probe, normalize }), partial.mp4);
    const made = probe(partial.mp4);
    const want = { ...FORMATS[f.id], frames: totalFrames(f.keeps) };
    for (const key of ["width", "height", "frames"]) if (made[key] !== want[key]) throw new Error(`${f.key} rendered with ${key} ${made[key]} instead of ${want[key]}; the file was not delivered`);
    const old = Object.entries(files).filter(([, file]) => fs.existsSync(file)).map(([key, file]) => [key, sha256File(file)]);
    save(out("renders.json"), { ...records, [f.key]: { replacing: hash, ...Object.fromEntries(old) } });
    Object.values(files).forEach(fresh); // both old files go first, so a retry never meets half a replacement
    records = { ...records, [f.key]: { hash, mp4: sha256File(partial.mp4), srt: sha256File(partial.srt) } };
    save(out("renders.json"), records); // before the renames, so a retry recognises its own files
    for (const key of ["srt", "mp4"]) fs.renameSync(partial[key], files[key]);
    console.log(`${f.key}: ${files.mp4}`);
  }
}

function music(_, { replace }) {
  makeMusic(musicDir, { replace });
  console.log(`\nLibrary in ${musicDir}:`);
  for (const t of readCatalog(musicDir).tracks) console.log(`  ${t.id}  ${t.title}  (${t.license})`);
  console.log(`To use one, add "music": { "track": "sound-01" } to a video's edit.json. Leave it out for no music.`);
}

function voices(_, { lang }) {
  const chosen = readVoices();
  for (const l of lang ? [lang] : Object.keys(LANGUAGE_NAMES)) {
    if (!Object.hasOwn(LANGUAGE_NAMES, l)) throw new Error(`--lang must be ${Object.keys(LANGUAGE_NAMES).join(" or ")}, not "${l}"`);
    console.log(`${LANGUAGE_NAMES[l]}${chosen[l] ? `, saved choice: ${JSON.stringify(chosen[l])}` : ""}`);
    console.log("  original: the recording's own sound");
    let installed = "";
    try { installed = run("say", ["-v", "?"]); } catch { console.log("  say: not available on this computer"); }
    for (const [, voice] of installed.matchAll(new RegExp(`^(.+?)\\s+${l}_[A-Z]{2}\\s+#`, "gm"))) console.log(`  say: ${voice}`);
    const piper = fs.existsSync(PIPER_VOICES) ? fs.readdirSync(PIPER_VOICES).filter((v) => v.startsWith(`${l}_`) && v.endsWith(".onnx")) : [];
    for (const v of piper) console.log(`  piper: ${v.slice(0, -5)}`);
    if (!piper.length) console.log(`  piper: no ${l} voice in ${PIPER_VOICES}`);
  }
  console.log(`Note: ${SAY_LICENSE}`);
}

const SAMPLE = { en: "Hi everyone. Today we deploy to Kubernetes, and check the pods with kubectl.", vi: "Chào mọi người. Hôm nay chúng ta deploy lên Kubernetes, rồi kiểm tra các pod bằng kubectl." };
function preview(_, { lang, provider, voice, speed, save: keep }) {
  if (!Object.hasOwn(SAMPLE, lang ?? "")) throw new Error(`preview needs --lang ${Object.keys(SAMPLE).join(" or ")}`);
  const base = readVoices()[lang] ?? DEFAULT_VOICE[lang];
  const picked = { ...base, ...(provider && { provider }), ...(voice && { voice }), ...(speed && { speed: Number(speed) }) };
  if (picked.provider === "original") delete picked.voice;
  const parsed = voiceShape.safeParse(picked);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join(".") || "voice"}: ${i.message}`).join("; "));
  if (parsed.data.provider !== "original") {
    fs.mkdirSync(results, { recursive: true });
    const spoken = path.join(work, "preview.wav");
    speak(parsed.data, SAMPLE[lang], spoken, { ffmpeg, work });
    const output = path.join(results, `voice-preview-${lang}-${parsed.data.provider}-${videoName(parsed.data.voice)}.wav`);
    ffmpeg("-i", spoken, "-af", `atempo=${parsed.data.speed}`, fresh(output));
    console.log(`Listen: ${output}`);
    if (parsed.data.provider === "say") console.log(`Note: ${SAY_LICENSE}`);
  }
  if (keep) {
    fs.mkdirSync(library, { recursive: true });
    save(voicesFile, { ...readVoices(), [lang]: parsed.data });
    console.log(`Saved as the ${LANGUAGE_NAMES[lang]} voice in ${voicesFile}`);
  }
}

function localize(name, { lang, replace }) {
  if (!Object.hasOwn(LANGUAGE_NAMES, lang ?? "")) throw new Error(`localize needs --lang ${Object.keys(LANGUAGE_NAMES).join(" or ")}`);
  if (name !== videoName(name)) throw new Error(`"${name}" is not a video name. Use the recording's name without its extension`);
  const out = (file) => path.join(results, `${name}-${file}`);
  for (const f of ["edit.json", "captions.json", "job.json"]) if (!fs.existsSync(out(f))) throw new Error(`${out(f)} is missing. Run propose first`);
  partials.push(lock(out("lock")));
  const mine = versionFiles(name, lang);
  const target = mine("script.json");
  if (fs.existsSync(target) && !replace) throw new Error(`${target} exists. Edit it, or use --replace to start again (the old one is kept as a backup)`);
  const edit = readJson(out("edit.json"));
  const { plan, captions } = parsePlan(edit, readJson(out("captions.json")), edit.source);
  const sourceLanguage = readJson(out("job.json")).lang;
  // The recording's own language keeps its own voice unless a voice was chosen.
  const voice = readVoices()[lang] ?? (lang === sourceLanguage ? { provider: "original", speed: 1 } : DEFAULT_VOICE[lang]);
  if (fs.existsSync(target)) fs.renameSync(target, mine(`script-backup-${new Date().toISOString().replace(/\D/g, "").slice(0, 17)}.json`));
  save(target, scriptSkeleton({ plan, captions, language: lang, sourceLanguage, voice }));
  console.log(`${lang === sourceLanguage ? "Check the text" : `Translate "text" and "steps" into ${LANGUAGE_NAMES[lang]}`} in ${target}\nThen: check ${name} --lang ${lang}`);
}

// [action, options it takes, whether it needs a video or file name]
const commands = {
  doctor: [() => doctor({ root, library, FFMPEG, MODEL }), [], false],
  propose: [propose, ["lang", "replace"], true],
  check: [check, ["lang"], true],
  approve: [approve, ["lang"], true],
  render: [render, ["lang", "replace"], true],
  music: [music, ["replace"], false],
  voices: [voices, ["lang"], false],
  preview: [preview, ["lang", "provider", "voice", "speed", "save"], false],
  localize: [localize, ["lang", "replace"], true],
};
try {
  const { values, positionals: [command, target, ...extra] } = parseArgs({ allowPositionals: true, options: { lang: { type: "string" }, replace: { type: "boolean" }, provider: { type: "string" }, voice: { type: "string" }, speed: { type: "string" }, save: { type: "boolean" } } });
  const [action, allowed, named] = Object.hasOwn(commands, command ?? "") ? commands[command] : [];
  if (!action || Boolean(target) !== named || extra.length) throw new Error("usage: video.mjs propose <file in raw/> [--lang en|vi] [--replace] | localize <name> --lang en|vi [--replace] | check <name> [--lang] | approve <name> [--lang] | render <name> [--lang] [--replace] | music [--replace] | voices [--lang] | preview --lang en|vi [--provider] [--voice] [--speed] [--save] | doctor");
  const unknown = Object.keys(values).find((v) => !allowed.includes(v));
  if (unknown) throw new Error(`${command} does not take --${unknown}`);
  await action(target, values);
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
