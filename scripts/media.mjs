// File safety: where recordings may come from, how results are written, and what an approval covers.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const videoName = (target) => path.parse(target).name.replace(/[^\p{L}\p{N}_-]+/gu, "-");
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null);

export function sha256File(file) {
  const hash = createHash("sha256");
  const chunk = Buffer.alloc(1 << 22);
  const fd = fs.openSync(file, "r");
  try {
    for (let n; (n = fs.readSync(fd, chunk)) > 0;) hash.update(chunk.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

/** The real path of a recording. It must be a file inside raw/, also after following links. */
export function rawFile(library, target) {
  const raw = path.join(library, "raw");
  const refuse = (why) => { throw new Error(`${target}: ${why}. Recordings must be files inside ${raw}`); };
  if (path.isAbsolute(target)) refuse("give the file name, not a full path");
  if (!fs.existsSync(path.join(raw, target))) refuse("not found");
  const real = fs.realpathSync(path.join(raw, target));
  if (!real.startsWith(fs.realpathSync(raw) + path.sep)) refuse("is outside the recordings folder");
  if (!fs.statSync(real).isFile()) refuse("is not a file");
  return real;
}

/** Write a small file in one step, so an interrupted run never leaves half of it. */
export function save(file, value) {
  const partial = `${file}.${process.pid}.partial`; // the cache is shared by commands that run at the same time
  fs.rmSync(partial, { force: true });
  fs.writeFileSync(partial, typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(partial, file);
}

/** Remove whatever is at an output path, so that a tool writing there cannot write through a link. */
export function fresh(file) {
  fs.rmSync(file, { force: true });
  return file;
}

/** Let one command at a time work on a video. Returns the lock file; a lock left by a dead process is taken over. */
export function lock(file) {
  const mine = `${file}-${process.pid}`;
  const take = () => { // a link appears in one step with its content, and fails if the lock exists
    fs.writeFileSync(fresh(mine), String(process.pid));
    try { fs.linkSync(mine, file); } finally { fresh(mine); }
    return file;
  };
  try { return take(); } catch (e) { if (e.code !== "EEXIST") throw e; }
  const owner = Number(fs.readFileSync(file, "utf8"));
  let running = false;
  try { running = owner > 0 && process.kill(owner, 0); } catch (e) { running = e.code === "EPERM"; }
  if (running) throw new Error(`another command (process ${owner}) is working on this video. Wait for it to finish`);
  fresh(file);
  return take();
}

/** One hash over the recording, the working copy, the exact edit plan and captions, the template that draws them, and
 * whatever else ends up in the video: a language script, its narration and the music. */
export const approvalHash = ({ source, input, edit, captions, template, extra = [] }) => sha256(JSON.stringify([source, input, edit, captions, template, ...extra]));

/** Problems in the recording's sound, from ffmpeg's loudness measurement (null when there is no audio track). */
export function audioNotes(loudness) {
  if (!loudness) return ["The recording has no audio track."];
  const { input_i, input_tp } = loudness;
  if (!(input_i > -70)) return ["The audio track is silent. Check the microphone if you were speaking."];
  return [
    ...(input_i < -35 ? [`The sound is very quiet (${input_i} LUFS). It will be raised, together with its noise.`] : []),
    ...(input_tp > -0.1 ? [`The sound reaches ${input_tp} dBTP and may be distorted. That cannot be repaired.`] : []),
  ];
}

/** Why this process may not record an approval, or null. Approval belongs to a person at a terminal. */
export function approvalBlocker(env, stdin, stdout) {
  const agent = ["CLAUDECODE", "CODEX_SANDBOX", "CODEX_THREAD_ID", "CURSOR_AGENT", "AI_AGENT"].find((key) => env[key]);
  if (agent) return `this shell belongs to an AI agent (${agent} is set). Run approve yourself in your own terminal`;
  return stdin.isTTY && stdout.isTTY ? null : "approve needs a person at an interactive terminal";
}

/**
 * What to do with one format's outputs: "skip" when they are finished for this approval, "render" when nothing is in
 * the way, "blocked" when a file would be overwritten.
 */
export function outputState(files, record, hash) {
  if (record?.replacing === hash) { // an allowed replacement was interrupted: go on if only the files it covered are there
    return Object.keys(files).every((key) => !fs.existsSync(files[key]) || record[key] === sha256File(files[key])) ? "render" : "blocked";
  }
  const state = (key) => (!fs.existsSync(files[key]) ? "missing" : record?.hash === hash && record[key] === sha256File(files[key]) ? "done" : "other");
  const states = Object.keys(files).map(state);
  if (states.includes("other")) return "blocked";
  return states.every((s) => s === "done") ? "skip" : "render";
}

/** A delivered video of an approved edit, for use as footage, with its hash. render records what it delivered, after the approval. */
export function approvedVideo(results, name, format) {
  const ask = `Only a person can approve it, in their own terminal: node scripts/video.mjs approve ${name}, then render ${name}`;
  if (name !== videoName(name)) throw new Error(`"${name}" is not a video name`);
  const record = readJson(path.join(results, `${name}-renders.json`))?.[format];
  const file = path.join(results, `${name}-${format}.mp4`);
  // Without the hash of its approval, the record is of a replacement that was interrupted, and the file may be anything.
  if (!record?.hash || !record.mp4 || !fs.existsSync(file)) throw new Error(`there is no approved ${format} video of "${name}", so its footage cannot be used. ${ask}`);
  if (sha256File(file) !== record.mp4) throw new Error(`${name}-${format}.mp4 is not the file that was approved and rendered. ${ask}`);
  return { file, sha256: record.mp4 };
}
