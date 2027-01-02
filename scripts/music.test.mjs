// Its own file, because composing takes seconds and test files run side by side.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findTrack, readCatalog } from "./audio.mjs";
import { makeMusic } from "./make-music.mjs";
import { sha256File } from "./media.mjs";

test("the built-in music is made once, loops, and can be chosen by mood", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-music-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lines = [];
  t.mock.method(console, "log", (l) => lines.push(l));
  await makeMusic(dir);
  const { tracks } = readCatalog(dir);
  assert.deepEqual(tracks.map((x) => x.mood), ["calm", "warm", "modern", "inspirational"]);
  assert.ok(tracks.every((x) => x.source && x.license && x.loop));
  assert.equal(findTrack(dir, "calm").id, "sound-01");
  assert.equal(findTrack(dir, "sound-03").mood, "modern");
  for (const track of tracks) { // the end runs on into the start: no step louder than those inside the track
    const sound = fs.readFileSync(path.join(dir, track.file));
    const left = (i) => sound.readInt16LE(44 + i * 4);
    const last = (sound.length - 44) / 4 - 1;
    let most = 0;
    for (let i = 1; i < 48000; i++) most = Math.max(most, Math.abs(left(i) - left(i - 1)));
    assert.ok(Math.abs(left(0) - left(last)) <= most, track.id);
  }

  const made = sha256File(path.join(dir, "sound-01.wav"));
  await makeMusic(dir);
  assert.ok(lines.includes("sound-01.wav: exists, kept"));
  assert.equal(sha256File(path.join(dir, "sound-01.wav")), made);
  // As after an interrupted run, and as in a library from before moods existed.
  const { mood, ...old } = tracks[1];
  fs.writeFileSync(path.join(dir, "catalog.json"), JSON.stringify({ tracks: [old, tracks[2], tracks[3]] }));
  await makeMusic(dir);
  assert.ok(lines.some((l) => l.startsWith("sound-01.wav: listed")));
  assert.equal(readCatalog(dir).tracks.find((x) => x.id === "sound-02").mood, mood);
});
