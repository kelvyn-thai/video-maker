// Measures a finished video. Every result here is a number or a time, never an opinion. What needs eyes, ears or an audience
// is listed as not checked.
import fs from "node:fs";
import path from "node:path";
import { analyse, FFMPEG, loudness, probe, rangesIn, run } from "./ffmpeg.mjs";

export const TARGET = { lufs: -14, peak: -1 };
export const NOT_CHECKED = ["how natural the voice sounds", "whether the music suits the story", "whether the picture is beautiful", "whether people keep watching"];

const check = (name, ok, value, note) => ({ name, ok, value, ...(note && { note }) });
const spans = (list) => list.map(([a, b]) => `${a.toFixed(1)}-${b.toFixed(1)}s`).join(", ");

/**
 * Measure one file. expect may hold width, height, seconds, captions ({ text, startMs, endMs }) and match, a function that
 * compares what is heard in the final mix with the script: { off: the share of letters that differ, unclear: [notes] }.
 */
export function measure(file, expect = {}) {
  const checks = [];
  const info = probe(file);
  const streams = JSON.parse(run(`${FFMPEG}/ffprobe`, ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  const video = streams.streams.find((s) => s.codec_type === "video");
  const audio = streams.streams.find((s) => s.codec_type === "audio");
  const seconds = Number(video.duration ?? streams.format.duration);

  // One pass over the picture for decoding errors, black parts and frozen parts.
  const log = analyse(["-v", "info", "-xerror", "-i", file, "-an", "-vf", "blackdetect=d=0.1:pix_th=0.06:pic_th=0.98,freezedetect=n=-62dB:d=4"]);
  const black = [...log.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const frozen = rangesIn(log, "lavfi.freezedetect.freeze", seconds);
  checks.push(check("decodes without errors", true, `${info.frames} frames`));
  checks.push(check("video format", video.codec_name === "h264" && video.pix_fmt === "yuv420p", `${video.codec_name}, ${video.pix_fmt}`));
  if (expect.width) checks.push(check("size", info.width === expect.width && info.height === expect.height, `${info.width}x${info.height}`, `expected ${expect.width}x${expect.height}`));
  checks.push(check("frame rate", video.avg_frame_rate === `${expect.fps ?? 30}/1`, video.avg_frame_rate));
  if (expect.seconds) checks.push(check("length", Math.abs(seconds - expect.seconds) < 0.1, `${seconds.toFixed(2)}s`, `expected ${expect.seconds.toFixed(2)}s`));
  checks.push(check("no black parts", !black.length, black.length ? spans(black) : "none"));
  checks.push(check("no frozen parts over 4 s", !frozen.length, frozen.length ? spans(frozen) : "none"));

  checks.push(check("has sound", Boolean(audio), audio ? `${audio.codec_name}, ${audio.sample_rate} Hz` : "none"));
  if (audio) {
    checks.push(check("sound and picture are equally long", Math.abs(Number(audio.duration) - seconds) < 0.1, `${(Number(audio.duration) - seconds).toFixed(3)}s apart`));
  }
  if (audio && expect.silent) checks.push(check("silent, as planned", true, "no voice, music or effects"));
  else if (audio) {
    const { input_i, input_tp } = loudness(file);
    checks.push(check("loudness", Math.abs(input_i - TARGET.lufs) <= 1, `${input_i} LUFS`, `target ${TARGET.lufs}, within 1`));
    checks.push(check("true peak", input_tp <= TARGET.peak, `${input_tp} dBTP`, `at most ${TARGET.peak}`));
    const silent = rangesIn(analyse(["-i", file, "-vn", "-af", "silencedetect=noise=-50dB:d=1.5"]), "silence", seconds);
    checks.push(check("no silence over 1.5 s", !silent.length, silent.length ? spans(silent) : "none"));
  }

  if (expect.captions?.length) {
    const c = expect.captions;
    const fast = c.map((p) => ({ ...p, rate: p.text.replace(/\s/g, "").length / ((p.endMs - p.startMs) / 1000) })).filter((p) => p.rate > 24);
    const overlap = c.filter((p, i) => i && p.startMs < c[i - 1].endMs - 1);
    checks.push(check("captions stay inside the video", c.at(-1).endMs <= seconds * 1000 + 100 && !overlap.length, `${c.length} captions`));
    checks.push(check("captions can be read in time", fast.length <= c.length * 0.1, `${fast.length} of ${c.length} over 24 letters a second`, fast.slice(0, 3).map((p) => `"${p.text}"`).join(", ")));
  }
  if (expect.match && audio) {
    const { off, unclear } = expect.match(file);
    checks.push(check("speech is understood over the music", off <= 0.12 && !unclear.length, `${Math.round((1 - off) * 100)}% of the letters`, unclear.join("; ")));
  }
  return { file: path.basename(file), seconds: +seconds.toFixed(2), bytes: fs.statSync(file).size, passed: checks.every((c) => c.ok), checks };
}

const mark = (ok) => (ok ? "pass" : "**FAIL**");
/** A readable report. judgments come from a person or an agent who looked and listened, and name who it was. */
export function describeReview(title, files, { voices = [], judgments = [], times = [] } = {}) {
  const rows = files.flatMap((f) => [`\n## ${f.file}\n`, `${f.seconds}s, ${(f.bytes / 1e6).toFixed(1)} MB\n`, "| Check | Result | Measured | Note |", "|---|---|---|---|",
    ...f.checks.map((c) => `| ${c.name} | ${mark(c.ok)} | ${String(c.value).replaceAll("|", "/")} | ${(c.note ?? "").replaceAll("|", "/")} |`)]);
  return [`# ${title}: quality report`, "", "# Measured", ...rows,
    ...(voices.length ? ["\n## Narration\n", "| Language | Voice | Sentences | Spoken again | Still different |", "|---|---|---|---|---|", ...voices.map((v) => `| ${v.lang} | ${v.voice} | ${v.sentences} | ${v.again} | ${v.different.map((d) => `"${d.text}" heard as "${d.heard}"`).join("; ").replaceAll("|", "/") || "none"} |`)] : []),
    ...(times.length ? ["\n## Time taken\n", ...times.map((t) => `- ${t}`)] : []),
    "\n# Judgment\n", judgments.length ? judgments.map((j) => `- ${j.topic}: ${j.score}/5. ${j.why} (${j.by})`).join("\n") : "Nobody has judged this video yet. See skills/video-maker-quality-review.md.",
    "\n# Not checked by measurement\n", ...NOT_CHECKED.map((n) => `- ${n}`), ""].join("\n");
}
