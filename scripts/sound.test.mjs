import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyse, ffmpeg, probe } from "./ffmpeg.mjs";
import { EFFECT_NAMES, effectsWav, mixSound } from "./sound.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-sound-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const samples = (wav) => new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);

test("every effect is audible, quiet, ends at silence, and is the same every time", () => {
  for (const sound of EFFECT_NAMES) {
    const wav = effectsWav([{ at: 0.1, sound }], 2);
    const s = samples(wav);
    const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / 32767;
    assert.ok(peak > 0.01 && peak < 0.2, `${sound} peaks at ${peak}`);
    assert.ok(Math.abs(s[Math.round(0.1 * 48000)]) < 400 && s.at(-1) === 0, sound);
    assert.ok(wav.equals(effectsWav([{ at: 0.1, sound }], 2)), sound);
  }
  assert.equal(samples(effectsWav([{ at: 1.9, sound: "chime" }], 2)).length, 96000, "an effect at the end is cut, not added to the length");
});

test("music goes down while someone speaks, comes back, and the mix has the exact length", () => {
  const voice = path.join(dir, "voice.wav"), music = path.join(dir, "music.wav"), out = path.join(dir, "mix.wav");
  ffmpeg("-f", "lavfi", "-i", "sine=300:d=10", "-af", "volume='if(between(t,3,6),1,0)':eval=frame", voice);
  ffmpeg("-f", "lavfi", "-i", "sine=3000:d=3", music); // shorter than the video, so it has to loop
  ffmpeg(...mixSound({ voice, voiceGain: 0, effects: null, music, musicGain: -14, seconds: 10 }, out));
  assert.ok(Math.abs(probe(out, false).duration - 10) < 0.02);
  const level = (from, to) => Number(analyse(["-ss", String(from), "-t", String(to - from), "-i", out, "-af", "highpass=2000,highpass=2000,volumedetect"]).match(/mean_volume: (-?[\d.]+)/)[1]);
  const [before, during, after, end] = [level(1.5, 2.8), level(4, 5.8), level(7, 7.9), level(9.7, 10)];
  assert.ok(before - during > 4, `music: ${before} before, ${during} during speech`);
  assert.ok(Math.abs(after - before) < 2.5, `music: ${after} after speech`);
  assert.ok(end < after - 6, "it fades out");
});
