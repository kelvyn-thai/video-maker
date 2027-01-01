// The FFmpeg and FFprobe calls shared by the recording editor and the studio: run, measure and level.
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
export const FFMPEG = process.env.FFMPEG_DIR ?? "/opt/homebrew/opt/ffmpeg-full/bin";

export function run(cmd, args, stdio = ["ignore", "pipe", "pipe"]) {
  try {
    return execFileSync(cmd, args, { cwd: root, stdio, maxBuffer: 1 << 28 })?.toString();
  } catch (e) {
    const why = e.code === "ENOENT" ? "it is not installed. Run: npm run doctor" : (e.stderr?.toString().trim().split("\n").slice(-6).join("\n") || e.message);
    throw new Error(`${path.basename(cmd)} failed: ${why}`);
  }
}
export const ffmpeg = (...args) => run(`${FFMPEG}/ffmpeg`, ["-y", ...args]);
/** Run an analysis filter and return ffmpeg's log, which is where the filter reports. */
export function analyse(args) {
  const { status, stderr, error } = spawnSync(`${FFMPEG}/ffmpeg`, [...args, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (error || status !== 0) throw new Error(`ffmpeg analysis failed: ${error?.message ?? stderr.slice(-2000)}`);
  return stderr;
}
const TARGET = "loudnorm=I=-14:TP=-1.5:LRA=11"; // the usual level for online video; YouTube publishes no exact number
/** Loudness of a file's sound, or null without an audio track. Silence measures -Infinity. */
export function loudness(file) {
  if (!probe(file, false).hasAudio) return null;
  const log = analyse(["-i", file, "-vn", "-af", `${TARGET}:print_format=json`]);
  const values = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === "-inf" ? -Infinity : Number(v)]));
}
/** Bring a rendered video to the target level without touching its picture. */
export function normalize(id, file, output) {
  const m = loudness(file);
  if (!m || !(m.input_i > -70)) { console.log(`${id}: no sound to level`); return false; }
  ffmpeg("-i", file, "-c:v", "copy", "-af", `${TARGET}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
    "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
  const after = loudness(output);
  console.log(`${id}: sound went from ${m.input_i} to ${after.input_i} LUFS, peak ${after.input_tp} dBTP`);
  if (Math.abs(after.input_i + 14) > 1 || after.input_tp > -1) console.log(`${id}: note: that is outside the target of -14 LUFS and -1 dBTP, so listen to it`);
  return true;
}
/** The level in dB of the room and the microphone: 8% of the 10 ms steps are quieter. Digital silence does not count. */
export function noiseFloor(file) {
  const pcm = execFileSync(`${FFMPEG}/ffmpeg`, ["-v", "error", "-i", file, "-vn", "-ar", "16000", "-ac", "1", "-f", "s16le", "-"], { maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });
  const levels = [];
  for (let at = 0; at + 320 <= pcm.length; at += 320) {
    let sum = 0;
    for (let i = at; i < at + 320; i += 2) sum += pcm.readInt16LE(i) ** 2;
    if (sum) levels.push(10 * Math.log10(sum / 160 / 32768 ** 2));
  }
  return levels.length ? levels.sort((a, b) => a - b)[Math.floor(levels.length * 0.08)] : -Infinity;
}
/**
 * Everything below this level counts as silence: relative to the speech, so that a quiet microphone is not mistaken for
 * silence, but above the noise of the room, or a noisy recording would have no pause at all. Peaks of noise reach
 * about 16 dB over its average.
 */
export const silenceLevel = (speech, floor) => (speech > -70 ? Math.max(-60, Math.min(-35, Math.max(speech - 20, Math.min(floor + 16, speech - 8)))) : -35);
export const rangesIn = (log, kind, duration) => {
  const times = (edge) => [...log.matchAll(new RegExp(`${kind}_${edge}: (-?[\\d.]+)`, "g"))].map((m) => Number(m[1]));
  const ends = times("end");
  return times("start").map((s, i) => [Math.max(0, s), ends[i] ?? duration]);
};
export function probe(file, needsVideo = true) {
  const { streams, format } = JSON.parse(run(`${FFMPEG}/ffprobe`, ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]));
  const v = streams.find((s) => s.codec_type === "video");
  if (!v && needsVideo) throw new Error(`${file} has no video`);
  return { width: v?.width, height: v?.height, duration: Number(v?.duration ?? format.duration), frames: Number(v?.nb_frames), hasAudio: streams.some((s) => s.codec_type === "audio") };
}
