// doctor                       -> checks that everything needed is installed
// Media lives in ~/Documents/video-maker (override: VIDEO_MAKER_MEDIA), outside this public repo. Files in raw/ are only read.
// propose <file in raw/> [--lang en|vi] [--replace]  -> results/<name>-{input.mp4,captions.json,edit.json,timeline.md,contact.jpg,privacy-*.jpg}
// check <name>                 -> validates the plan and renders still frames: results/<name>-{review.md,check-landscape.jpg,check-portrait.jpg}
// approve <name>               -> a person confirms the checked plan at a terminal: results/<name>-approval.json
// render <name> [--replace]    -> results/<name>-{landscape,portrait}.{mp4,srt}, only for an approved, unchanged plan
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
import { approvalBlocker, approvalHash, audioNotes, fresh, lock, outputState, rawFile, readJson, save, sha256, sha256File, videoName } from "./media.mjs";

const root = path.resolve(import.meta.dirname, "..");
const FFMPEG = process.env.FFMPEG_DIR ?? "/opt/homebrew/opt/ffmpeg-full/bin";
const MODEL = process.env.WHISPER_MODEL ?? path.join(os.homedir(), ".cache/whisper.cpp/ggml-large-v3-turbo.bin");
const LANGUAGES = { en: "eng.txt", vi: "vi.txt" }; // names whisper tends to mishear
const library = path.resolve(process.env.VIDEO_MAKER_MEDIA ?? path.join(os.homedir(), "Documents/video-maker"));
const results = path.join(library, "results"); // stays flat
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
  if (!probe(file).hasAudio) return null;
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
function probe(file) {
  const { streams } = JSON.parse(run(`${FFMPEG}/ffprobe`, ["-v", "error", "-show_streams", "-of", "json", file]));
  const v = streams.find((s) => s.codec_type === "video");
  if (!v) throw new Error(`${file} has no video`);
  return { width: v.width, height: v.height, duration: Number(v.duration), frames: Number(v.nb_frames), hasAudio: streams.some((s) => s.codec_type === "audio") };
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

/** Read, verify and validate a proposal. Later steps use only what was hashed here, never the files again. */
function load(name) {
  if (name !== videoName(name)) throw new Error(`"${name}" is not a video name. Use the recording's name without its extension`);
  const out = (file) => path.join(results, `${name}-${file}`);
  for (const f of ["edit.json", "captions.json", "input.mp4"]) if (!fs.existsSync(out(f))) throw new Error(`${out(f)} is missing. Run propose first`);
  partials.push(lock(out("lock")));
  const parse = (file) => {
    const text = fs.readFileSync(out(file), "utf8");
    try { return { value: JSON.parse(text), hash: sha256(text) }; } catch (e) { throw new Error(`${out(file)} is not valid JSON: ${e.message}`); }
  };
  const edit = parse("edit.json");
  const transcript = parse("captions.json");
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
  const hash = approvalHash({ source: plan.source.sha256, input: working, edit: edit.hash, captions: transcript.hash,
    template: fs.readdirSync(path.join(root, "src")).sort().map((f) => sha256File(path.join(root, "src", f))).join() });
  const formats = Object.keys(FORMATS).filter((id) => plan[id]).map((id) => {
    const { keeps, zooms, highlights, steps, focus = [] } = plan[id];
    const props = path.join(work, `${id}.json`);
    save(props, { profile: plan.profile, highlights, steps, source: { width: plan.source.width, height: plan.source.height }, keeps, zooms, focus, redactions: plan.privacy.redactions, captions: plan[id].captions ?? captions });
    return { id, ...plan[id], captions: plan[id].captions ?? captions, props };
  });
  let bundled;
  /** Run a Remotion command on one composition, bundling the template once. */
  const remotion = (command, format, file, ...args) => {
    if (!bundled) {
      bundled = path.join(work, "bundle");
      run(path.join(root, "node_modules/.bin/remotion"), ["bundle", "src/index.tsx", `--out-dir=${bundled}`, `--public-dir=${media}`]);
    }
    run(path.join(root, "node_modules/.bin/remotion"), [command, bundled, format.id, file, `--props=${format.props}`, ...args], command === "render" ? "inherit" : undefined);
  };
  return { name, out, plan, captions, hash, formats, remotion };
}

const sheetHashes = (out, formats) => [out("review.md"), ...formats.map((f) => out(`check-${f.id}.jpg`))].map((f) => (fs.existsSync(f) ? sha256File(f) : "missing")).join();

function check(name) {
  const { out, plan, captions, hash, formats, remotion } = load(name);
  fs.rmSync(out("check.json"), { force: true }); // an interrupted check does not count
  save(out("review.md"), describePlan(name, plan) + narration(captions)
    + formats.filter((f) => plan[f.id].captions).map((f) => narration(f.captions, `${f.id} only`)).join(""));
  for (const f of formats) {
    // The middle of every kept part, focus area, zoom, highlight, step, hidden area and finding, and just outside each hidden area.
    const edges = plan.privacy.redactions.flatMap((r) => [[r.start - 0.2, r.start - 0.1], [r.end + 0.1, r.end + 0.2]]);
    const moments = [...f.keeps, ...edges, ...[...(f.focus ?? []), ...f.zooms, ...f.highlights, ...f.steps, ...plan.privacy.redactions, ...plan.privacy.findings].map((r) => [r.start, r.end])];
    const frames = [...new Set(moments.map((m) => outputFrame(m, f.keeps)).filter((n) => n !== null))].sort((a, b) => a - b);
    console.log(`${f.id}: making ${frames.length} still frames`);
    frames.forEach((n, i) => remotion("still", f, path.join(work, `${f.id}-${String(i).padStart(3, "0")}.png`), `--frame=${n}`));
    const columns = Math.min(frames.length, f.id === "portrait" ? 4 : 2);
    ffmpeg("-i", path.join(work, `${f.id}-%03d.png`), "-vf", `scale=${f.id === "portrait" ? 540 : 960}:-2,tile=${columns}x${Math.ceil(frames.length / columns)}:padding=12:color=gray`, "-frames:v", "1", "-q:v", "2", fresh(out(`check-${f.id}.jpg`)));
  }
  save(out("check.json"), { hash, sheets: sheetHashes(out, formats) });
  const open = openPrivacyIssues(plan);
  console.log(`The plan is valid. Look at ${formats.map((f) => out(`check-${f.id}.jpg`)).join(" and ")}`);
  if (!plan.portrait) console.log("Note: no portrait short is planned, so only the landscape video will be made.");
  if (formats.some((f) => f.id === "portrait" && !f.focus.length)) console.log("Note: portrait has no focus areas, so the whole screen is shown small.");
  console.log(open.length ? `Not ready for approval:\n${open.map((s) => `  - ${s}`).join("\n")}` : "Ready for approval by a person: approve " + name);
}

async function approve(name) {
  const blocked = approvalBlocker(process.env, process.stdin, process.stdout);
  if (blocked) throw new Error(blocked);
  const { out, plan, hash, formats } = load(name);
  const open = openPrivacyIssues(plan);
  if (open.length) throw new Error(`the privacy review is not finished:\n${open.map((s) => `  - ${s}`).join("\n")}`);
  const checked = readJson(out("check.json"));
  if (checked?.hash !== hash || checked.sheets !== sheetHashes(out, formats)) throw new Error("the plan or its check frames changed since the last check. Run check again and look at the new frames");
  console.log(`${describePlan(name, plan)}\nFrames: ${formats.map((f) => out(`check-${f.id}.jpg`)).join("\n        ")}\nNarration: ${out("review.md")}\n`);
  const phrase = `approve ${hash.slice(0, 8)}`;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(`Approving confirms that you looked at these frames and that nothing confidential is visible or spoken.\nType "${phrase}" to approve: `);
  terminal.close();
  if (answer.trim() !== phrase) throw new Error("not approved");
  save(out("approval.json"), { hash, approvedAt: new Date().toISOString() });
  console.log("Approved. Any change to the recording, plan, captions or video template cancels this approval.");
}

function render(name, { replace = false }) {
  const { out, plan, hash, formats, remotion } = load(name);
  const approval = readJson(out("approval.json"));
  if (!approval) throw new Error("this plan is not approved. A person has to run approve first");
  if (approval.hash !== hash) throw new Error("the recording, plan, captions or video template changed after approval. Run check, then a person has to approve again");
  let records = readJson(out("renders.json")) ?? {};
  const jobs = formats.map((f) => {
    const files = { mp4: out(`${f.id}.mp4`), srt: out(`${f.id}.srt`) };
    return { f, files, state: outputState(files, records[f.id], hash) };
  });
  const blocked = jobs.filter((j) => j.state === "blocked").map((j) => j.f.id);
  if (blocked.length && !replace) throw new Error(`${blocked.join(" and ")} output already exists and is not from this approval, or was edited. Move it away, or use --replace`);
  for (const { f, files, state } of jobs) {
    if (state === "skip") { console.log(`${f.id}: already finished`); continue; }
    const partial = { mp4: out(`${f.id}.partial.mp4`), srt: out(`${f.id}.partial.srt`), raw: out(`${f.id}.raw.partial.mp4`) };
    partials.push(...Object.values(partial).map(fresh));
    save(partial.srt, serializeSrt({
      lines: captionPages(remapCaptions(f.captions, f.keeps), PROFILES[plan.profile].captions[f.id].maxChars).map((p) => [{ text: p.text, startMs: p.startMs, endMs: p.endMs, timestampMs: null, confidence: null }]),
    }));
    console.log(`${f.id}: rendering ${(totalFrames(f.keeps) / FPS).toFixed(0)}s of video`);
    remotion("render", f, partial.raw);
    if (!normalize(f.id, partial.raw, partial.mp4)) fs.renameSync(partial.raw, partial.mp4);
    const made = probe(partial.mp4);
    const want = { ...FORMATS[f.id], frames: totalFrames(f.keeps) };
    for (const key of ["width", "height", "frames"]) if (made[key] !== want[key]) throw new Error(`${f.id} rendered with ${key} ${made[key]} instead of ${want[key]}; the file was not delivered`);
    const old = Object.entries(files).filter(([, file]) => fs.existsSync(file)).map(([key, file]) => [key, sha256File(file)]);
    save(out("renders.json"), { ...records, [f.id]: { replacing: hash, ...Object.fromEntries(old) } });
    Object.values(files).forEach(fresh); // both old files go first, so a retry never meets half a replacement
    records = { ...records, [f.id]: { hash, mp4: sha256File(partial.mp4), srt: sha256File(partial.srt) } };
    save(out("renders.json"), records); // before the renames, so a retry recognises its own files
    for (const key of ["srt", "mp4"]) fs.renameSync(partial[key], files[key]);
    console.log(`${f.id}: ${files.mp4}`);
  }
}

const commands = { doctor: [() => doctor({ root, library, FFMPEG, MODEL }), []], propose: [propose, ["lang", "replace"]], check: [check, []], approve: [approve, []], render: [render, ["replace"]] };
try {
  const { values, positionals: [command, target, ...extra] } = parseArgs({ allowPositionals: true, options: { lang: { type: "string" }, replace: { type: "boolean" } } });
  const [action, allowed] = Object.hasOwn(commands, command ?? "") ? commands[command] : [];
  if (!action || Boolean(target) === (command === "doctor") || extra.length) throw new Error("usage: video.mjs propose <file in raw/> [--lang en|vi] [--replace] | check <name> | approve <name> | render <name> [--replace] | doctor");
  const unknown = Object.keys(values).find((v) => !allowed.includes(v));
  if (unknown) throw new Error(`${command} does not take --${unknown}`);
  await action(target, values);
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
