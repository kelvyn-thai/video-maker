// Composes the built-in background tracks: piano over a soft breeze and faint leaf rustle, in four moods. Everything is
// computed here from sine waves and seeded noise, so the music is original and free to use. No samples.
// Each track is rendered into a circle: notes and reverb that pass the end continue at the start, so it loops cleanly.
import fs from "node:fs";
import path from "node:path";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { readCatalog } from "./audio.mjs";
import { save } from "./media.mjs";

const RATE = 48000;
const TRACKS = [
  // bar is the seconds per chord. pattern says how the notes of a chord follow each other.
  { id: "sound-01", title: "Morning Clearing", mood: "calm", bar: 8, pattern: "slow", seed: 7, chords: [[48, 55, 59, 64, 67], [45, 52, 55, 60, 64], [41, 48, 52, 57, 60], [43, 50, 55, 59, 62], [48, 55, 59, 64, 71], [52, 55, 59, 62, 67], [41, 48, 57, 64, 69], [43, 50, 57, 62, 67]] },
  { id: "sound-02", title: "Evening Pines", mood: "warm", bar: 8, pattern: "slow", seed: 21, chords: [[50, 57, 61, 66, 69], [47, 54, 57, 62, 66], [43, 50, 54, 59, 62], [45, 52, 57, 61, 64], [50, 57, 61, 66, 73], [42, 49, 57, 61, 64], [43, 50, 59, 66, 71], [45, 52, 59, 64, 69]] },
  { id: "sound-03", title: "Clear Signal", mood: "modern", bar: 4, pattern: "pulse", bpm: 120, seed: 33, chords: [[45, 57, 60, 64, 71], [41, 57, 60, 65, 72], [48, 55, 60, 64, 71], [43, 55, 59, 62, 69], [45, 57, 60, 64, 72], [41, 57, 60, 65, 69], [50, 57, 62, 65, 72], [43, 55, 59, 62, 71]] },
  { id: "sound-04", title: "First Light", mood: "inspirational", bar: 5, pattern: "rise", bpm: 72, seed: 54, chords: [[43, 55, 59, 62, 66], [40, 55, 59, 64, 67], [48, 55, 60, 64, 67], [50, 57, 62, 66, 69], [43, 55, 59, 62, 71], [47, 54, 59, 62, 66], [48, 55, 60, 64, 72], [50, 57, 62, 69, 74]] },
];

const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function compose({ chords, seed, bar: BAR, pattern }) {
  const length = chords.length * BAR * RATE;
  const next = random(seed);
  const channels = [new Float64Array(length), new Float64Array(length)];
  const note = (midi, at, gain, pan) => {
    const f = 440 * 2 ** ((midi - 69) / 12);
    const start = Math.round(at * RATE);
    for (let h = 1; h <= 6; h++) {
      const freq = f * h * Math.sqrt(1 + 0.0004 * h * h); // piano strings are slightly stiff
      const amp = gain / h ** 2.1;
      const decay = 0.45 + 0.3 * h;
      const samples = Math.round(Math.min(7, 9 / decay) * RATE);
      for (let i = 0; i < samples; i++) {
        const t = i / RATE;
        const v = amp * Math.min(1, t / 0.012) * Math.exp(-decay * t) * Math.min(1, (samples - i) / (RATE * 0.1))
          * (Math.sin(2 * Math.PI * freq * t) + Math.sin(2 * Math.PI * freq * 1.0012 * t)) / 2;
        const p = (start + i) % length;
        channels[0][p] += v * (1 - pan);
        channels[1][p] += v * pan;
      }
    }
  };
  chords.forEach((chord, bar) => {
    const at = bar * BAR;
    note(chord[0], at, 0.16, 0.45);
    // Modern: quiet even notes. Inspirational: each chord climbs to its top note.
    if (pattern === "pulse") for (let i = 0; i < 8; i++) note(chord[[1, 3, 2, 4, 3, 2, 4, 3][i]] + (i % 4 === 3 ? 12 : 0), at + i * (BAR / 8), 0.05 + (i % 4 ? 0 : 0.03), 0.3 + 0.4 * ((i % 4) / 3));
    if (pattern === "rise") [1, 2, 3, 4].forEach((tone, i) => note(chord[tone] + (i === 3 ? 12 : 0), at + 0.5 + i * (BAR / 6) + next() * 0.03, 0.08 + i * 0.012, 0.35 + 0.1 * i));
    // A gentle broken chord, never quite on the grid.
    if (pattern === "slow") [1, 2, 3, 4, 2].forEach((tone, i) => note(chord[tone], at + 0.9 + i * 1.3 + next() * 0.12, 0.1 + next() * 0.03, 0.35 + 0.3 * (tone / 4)));
  });
  // A small room: two feedback delays, run twice round the circle so the tail wraps.
  channels.forEach((c, side) => {
    for (const [seconds, feedback] of [[0.137 + side * 0.011, 0.35], [0.291 - side * 0.017, 0.28]]) {
      const d = Math.round(seconds * RATE);
      const dry = Float64Array.from(c);
      const wet = new Float64Array(length);
      for (let i = 0; i < length * 2; i++) wet[i % length] = feedback * (dry[(i - d + length * 2) % length] + wet[(i - d + length * 2) % length]);
      for (let i = 0; i < length; i++) c[i] += wet[i] * 0.6;
    }
  });
  // Breeze: low noise that swells slowly. Leaves: a much quieter high rustle.
  channels.forEach((c, side) => {
    const noise = Float64Array.from({ length }, () => next() * 2 - 1);
    let low = 0, lower = 0, high = 0, prev = 0;
    for (let i = 0; i < length * 2; i++) {
      const p = i % length;
      low += 0.06 * (noise[p] - low);
      lower += 0.06 * (low - lower);
      high = 0.7 * (high + noise[p] - prev);
      prev = noise[p];
      if (i < length) continue; // the first turn only settles the filters
      // Whole numbers of swells per loop, so the wind also joins up.
      const swell = 0.6 + 0.25 * Math.sin((2 * Math.PI * 3 * p) / length + side) + 0.15 * Math.sin((2 * Math.PI * 7 * p) / length + 2 * side);
      c[p] += 0.05 * swell * lower + 0.0012 * swell ** 3 * high;
    }
  });
  return channels;
}

function wav([left, right]) {
  const peak = [left, right].reduce((m, c) => c.reduce((n, v) => Math.max(n, Math.abs(v)), m), 0);
  const scale = (0.5 / peak) * 32767;
  const data = Buffer.alloc(44 + left.length * 4);
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22); data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(left.length * 4, 40);
  for (let i = 0; i < left.length; i++) {
    data.writeInt16LE(Math.round(left[i] * scale), 44 + i * 4);
    data.writeInt16LE(Math.round(right[i] * scale), 46 + i * 4);
  }
  return data;
}

/** Composing takes seconds of pure math, so every track gets its own thread. */
const composed = (track) => new Promise((resolve, reject) => {
  new Worker(new URL(import.meta.url), { workerData: track }).once("message", (sound) => resolve(Buffer.from(sound))).once("error", reject);
});
if (!isMainThread) parentPort.postMessage(wav(compose(workerData)));

/** Add the built-in tracks to the library. Files and catalog entries that exist are kept unless replace is set. */
export async function makeMusic(musicDir, { replace = false } = {}) {
  fs.mkdirSync(musicDir, { recursive: true });
  const catalog = readCatalog(musicDir);
  await Promise.all(TRACKS.map(async (track) => {
    const file = `${track.id}.wav`;
    const output = path.join(musicDir, file);
    const exists = fs.existsSync(output) && !replace;
    const listed = exists && catalog.tracks.find((t) => t.id === track.id);
    if (listed) {
      if (!listed.mood) { listed.mood = track.mood; save(path.join(musicDir, "catalog.json"), catalog); } // made before moods existed
      console.log(`${file}: exists, kept`);
      return;
    }
    const sound = await composed(track);
    // A file without an entry is ours only if it is exactly what this composes, for example after an interrupted run.
    if (exists && !sound.equals(fs.readFileSync(output))) { console.log(`${file}: not listed in catalog.json and not made by this command; kept, add its entry yourself`); return; }
    if (!exists) {
      const partial = `${output}.partial`;
      fs.rmSync(partial, { force: true });
      fs.writeFileSync(partial, sound, { flag: "wx" });
      fs.renameSync(partial, output);
    }
    const entry = { id: track.id, file, title: track.title, source: "composed by scripts/make-music.mjs", license: "original, free to use", loop: true, mood: track.mood, ...(track.bpm && { bpm: track.bpm }) };
    catalog.tracks = [...catalog.tracks.filter((t) => t.id !== track.id), entry].sort((a, b) => a.id.localeCompare(b.id));
    save(path.join(musicDir, "catalog.json"), catalog);
    console.log(`${file}: ${exists ? "listed" : "made"} "${track.title}"`);
  }));
}
