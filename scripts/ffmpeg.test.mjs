import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyse, FFMPEG, loudness, noiseFloor, rangesIn, silenceLevel } from "./ffmpeg.mjs";

test("the silence level follows the speech, and stays above the noise of the room", () => {
  assert.equal(silenceLevel(-20, -Infinity), -40); // clean recording: 20 dB below the speech
  assert.equal(silenceLevel(-30.2, -54), -38.2); // noisy and quiet: above the noise, not 20 dB below the speech
  assert.equal(silenceLevel(-30, -35), -38); // never into the speech
  assert.equal(silenceLevel(undefined, -Infinity), -35);
  assert.equal(silenceLevel(-Infinity, -Infinity), -35);
});

test("pauses are found in a quiet recording with noise", { skip: fs.existsSync(`${FFMPEG}/ffmpeg`) ? false : "FFmpeg not found" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-noise-"));
  try {
    const file = path.join(dir, "a.wav");
    // A tone that stops between 2 and 4 s, over constant noise that a level 20 dB below the speech does not clear.
    const { status, stderr } = spawnSync(`${FFMPEG}/ffmpeg`, ["-v", "error", "-f", "lavfi", "-i", "sine=f=300:d=6,volume='if(between(t,2,4),0,0.5)':eval=frame", "-f", "lavfi", "-i", "anoisesrc=d=6:a=0.006:seed=1", "-filter_complex", "[1]lowpass=f=3000[n];[0][n]amix=normalize=0", file], { encoding: "utf8" });
    assert.equal(status, 0, stderr);
    const speech = loudness(file).input_i;
    const pauses = (level) => rangesIn(analyse(["-i", file, "-af", `silencedetect=noise=${level}dB:d=1.2`]), "silence", 6).map((r) => r.map(Math.round));
    assert.deepEqual(pauses(speech - 20), [], "a level 20 dB below the speech misses it");
    assert.deepEqual(pauses(silenceLevel(speech, noiseFloor(file))), [[2, 4]]);
  } finally { fs.rmSync(dir, { recursive: true }); }
});
