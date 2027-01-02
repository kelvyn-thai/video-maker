// Sound effects and the final mix of a studio video. The effects are computed here from sine waves and seeded noise, so
// they are original and free to use. They stay far below the narration.
import fs from "node:fs";

const RATE = 48000;
const wave = (hz, t) => Math.sin(2 * Math.PI * hz * t);
/** A soft sound that starts and ends at silence. */
const shape = (t, length, rise = 0.004) => Math.min(1, t / rise) * Math.max(0, 1 - t / length) ** 2;

/** Each effect: its length in seconds, and its value at time t. noise gives a random number from -1 to 1. */
const EFFECTS = {
  key: { length: 0.045, make: (t, noise, turn) => shape(t, 0.045, 0.001) * (0.05 * noise() + 0.05 * wave(190 + ((turn * 37) % 60), t)) },
  tick: { length: 0.05, make: (t) => shape(t, 0.05) * 0.05 * wave(1250, t) },
  pop: { length: 0.13, make: (t) => shape(t, 0.13) * 0.11 * wave(430 + 900 * t, t) },
  chime: { length: 1.3, make: (t) => shape(t, 1.3) * (0.07 * wave(880, t) + 0.05 * wave(1318.5, t) * Math.min(1, t / 0.09) + 0.02 * wave(2637, t)) },
  sweep: { length: 0.5, make: (() => { let low = 0; return (t, noise) => { if (t === 0) low = 0; const open = 0.02 + 0.16 * Math.sin(Math.PI * (t / 0.5)) ** 2; low += open * (noise() - low); return 0.3 * low * Math.sin(Math.PI * (t / 0.5)) ** 2; }; })() },
};
export const EFFECT_NAMES = Object.keys(EFFECTS);

/** One 16-bit mono WAV with every cue at its time. Cues are { at, sound, turn }. */
export function effectsWav(cues, seconds) {
  const track = new Float32Array(Math.ceil(seconds * RATE));
  let seed = 11;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const { at, sound, turn = 0 } of cues) {
    const { length, make } = EFFECTS[sound];
    const from = Math.round(at * RATE);
    for (let i = 0; i < length * RATE && from + i < track.length; i++) track[from + i] += make(i / RATE, noise, turn);
  }
  const data = Buffer.alloc(44 + track.length * 2);
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(track.length * 2, 40);
  track.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return data;
}
export const writeEffects = (cues, seconds, file) => fs.writeFileSync(file, effectsWav(cues, seconds));

/**
 * FFmpeg arguments that lay music and effects under the narration. voiceGain brings the narration to -16 LUFS, and
 * musicGain puts the music a fixed distance below it. The music drops further while someone speaks. music and effects
 * may be null. The result is one sound file, brought to its final level afterwards.
 */
export function mixSound({ voice, voiceGain, effects, music, musicGain, seconds }, output) {
  const inputs = ["-i", voice];
  const graph = [`[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${voiceGain.toFixed(2)}dB,asplit=2[v][key]`];
  const parts = ["[v]"];
  if (effects) {
    inputs.push("-i", effects);
    graph.push("[1:a]aformat=channel_layouts=stereo[fx]");
    parts.push("[fx]");
  }
  if (music) {
    const at = effects ? 2 : 1;
    const out = Math.max(0, seconds - 3);
    inputs.push("-stream_loop", "-1", "-t", String(seconds), "-i", music);
    graph.push(`[${at}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${musicGain.toFixed(2)}dB,afade=t=in:d=1.2,afade=t=out:st=${out}:d=${seconds - out}[m]`);
    graph.push("[m][key]sidechaincompress=threshold=0.02:ratio=5:attack=20:release=700[bed]");
    parts.push("[bed]");
  } else graph.push("[key]anullsink");
  graph.push(`${parts.join("")}amix=inputs=${parts.length}:normalize=0:duration=longest,apad=whole_dur=${seconds},alimiter=limit=0.84:level=false[a]`);
  return [...inputs, "-filter_complex", graph.join(";"), "-map", "[a]", "-t", String(seconds), "-ar", "48000", output];
}
