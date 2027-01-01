// Measures a recording after propose, and suggests edits. It never cuts: the plan decides, and a person approves it.
import fs from "node:fs";
import path from "node:path";
import { captionPages, intersectRanges } from "../src/timeline.js";
import { analyse, loudness, noiseFloor, probe, rangesIn, silenceLevel } from "./ffmpeg.mjs";
import { readJson, save, videoName } from "./media.mjs";

const FILLERS = new Set(["um", "uh", "uhm", "umm", "erm", "er", "ah", "ờ", "à", "ừm", "ừ", "ờm"]);
// A word next to one of these may belong to a command, so nothing around it is suggested for a cut.
const COMMAND = /^-|[/_=|<>$]|\w\.\w|^(kubectl|docker|git|npm|npx|helm|alias|cat|vim?|cd|ls|sudo|echo|source|bash)$/i;
const clean = (w) => w.normalize("NFC").toLowerCase().replace(/^[^\p{L}\p{N}-]+|[^\p{L}\p{N}]+$/gu, "");

/** Filler words, except beside a command. Times in seconds. */
export function findFillers(words) {
  return words.flatMap((w, i) => (FILLERS.has(clean(w.text)) && ![words[i - 1], words[i + 1]].some((n) => n && COMMAND.test(clean(n.text))) ? [{ start: w.startMs / 1000, end: w.endMs / 1000, text: w.text.trim() }] : []));
}

/** Sentences that open with the same words as one shortly before: perhaps a second take. */
export function findRepeats(words, { opening = 3, within = 20 } = {}) {
  const sentences = captionPages(words, 400).map((p) => ({ start: p.startMs / 1000, text: p.text, head: p.words.map((w) => clean(w.text)).filter(Boolean) })).filter((s) => s.head.length >= opening);
  return sentences.flatMap((s, i) => {
    const earlier = sentences.slice(0, i).findLast((e) => s.start - e.start <= within && e.head.slice(0, opening).join(" ") === s.head.slice(0, opening).join(" "));
    return earlier ? [{ first: earlier.start, second: s.start, text: s.text }] : [];
  });
}

/** Pauses with a verdict: only one where nothing changes on screen may be cut. */
export const judgePauses = (pauses, still) => pauses.map((p) => {
  const covered = intersectRanges([p], still).reduce((n, [a, b]) => n + b - a, 0);
  return { start: +p[0].toFixed(2), end: +p[1].toFixed(2), protected: covered < (p[1] - p[0]) * 0.95 };
});

const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const table = (head, rows) => (rows.length ? `| ${head.join(" | ")} |\n|${head.map(() => "---|").join("")}\n${rows.map((r) => `| ${r.join(" | ").replaceAll("\n", " ")} |`).join("\n")}` : "None.");

export function analyzeRecording(results, name) {
  if (name !== videoName(name)) throw new Error(`"${name}" is not a video name`);
  const out = (file) => path.join(results, `${name}-${file}`);
  for (const f of ["input.mp4", "captions.json"]) if (!fs.existsSync(out(f))) throw new Error(`${out(f)} is missing. Run propose first`);
  const input = out("input.mp4");
  const words = readJson(out("captions.json"));
  const { width, height, duration, hasAudio } = probe(input);
  const level = hasAudio ? loudness(input) : null;
  const floor = hasAudio ? noiseFloor(input) : -Infinity;
  const pauses = hasAudio ? rangesIn(analyse(["-i", input, "-vn", "-af", `silencedetect=noise=${silenceLevel(level.input_i, floor)}dB:d=0.7`]), "silence", duration) : [];
  // A mouse that moves a little is still a still picture to the viewer, so this is looser than the rule for cutting.
  const still = rangesIn(analyse(["-i", input, "-an", "-vf", "fps=10,scale=960:-2,freezedetect=n=-60dB:d=1"]), "lavfi.freezedetect.freeze", duration);
  const scenes = [...analyse(["-i", input, "-an", "-vf", "fps=5,scale=640:-2,select='gt(scene,0.12)',showinfo"]).matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
  const speaking = duration - pauses.reduce((n, [a, b]) => n + b - a, 0);
  const report = {
    name, duration: +duration.toFixed(2), width, height,
    sound: level && { loudness: level.input_i, peak: level.input_tp, noiseFloor: +floor.toFixed(1), speechOverNoise: +(level.input_i - floor).toFixed(1) },
    pace: { words: words.length, perMinute: Math.round((words.length / duration) * 60), perMinuteSpeaking: Math.round((words.length / speaking) * 60) },
    pauses: judgePauses(pauses, still), still: still.filter(([a, b]) => b - a >= 6).map(([a, b]) => ({ start: +a.toFixed(1), end: +b.toFixed(1) })),
    stillShare: +(still.reduce((n, [a, b]) => n + b - a, 0) / duration).toFixed(2),
    changes: scenes, fillers: findFillers(words), repeats: findRepeats(words),
  };
  save(out("analysis.json"), report);
  const s = report.sound;
  save(out("analysis.md"), `# ${name}: analysis

Suggestions only. Nothing is cut: put what you agree with in ${name}-edit.json.

${table(["Measure", "Value"], [["Length", `${time(duration)} (${duration.toFixed(1)}s)`], ["Size", `${width}x${height}`], ["Loudness", s ? `${s.loudness} LUFS, peak ${s.peak} dBTP` : "no sound"], ["Speech over noise", s ? `${s.speechOverNoise} dB${s.speechOverNoise < 30 ? ", so raising the sound also raises the noise" : ""}` : "-"],
    ["Pace", `${report.pace.perMinute} words a minute, ${report.pace.perMinuteSpeaking} while speaking`], ["Still picture", `${Math.round(report.stillShare * 100)}% of the time`], ["Picture changes", String(scenes.length)], ["Filler words", String(report.fillers.length)]])}

## Still for 6 s or more: a place for a zoom, a diagram or a shorter cut

${table(["From", "To", "Seconds"], report.still.map((x) => [time(x.start), time(x.end), (x.end - x.start).toFixed(0)]))}

## Pauses

${table(["From", "Seconds", "Suggestion"], report.pauses.map((p) => [time(p.start), (p.end - p.start).toFixed(1), p.protected ? "keep: something happens on screen" : "can be shortened"]))}

## Filler words that can go

${table(["At", "Word"], report.fillers.map((f) => [time(f.start), f.text]))}

## Possible second takes

${table(["First", "Second", "Text"], report.repeats.map((r) => [time(r.first), time(r.second), r.text]))}
`);
  console.log(`${out("analysis.md")}\n${duration.toFixed(0)}s, still ${Math.round(report.stillShare * 100)}% of the time, ${report.pace.perMinute} words a minute, ${report.fillers.length} fillers, ${report.pauses.filter((p) => !p.protected).length} pauses to shorten`);
}
