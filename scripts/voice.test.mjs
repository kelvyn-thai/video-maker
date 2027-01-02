import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ffmpeg } from "./ffmpeg.mjs";
import { estimateCost, speakAll } from "./voice.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-voice-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const said = [];
const engine = async (text, output) => { said.push(text); ffmpeg("-f", "lavfi", "-i", "sine=300:d=0.6", "-af", "adelay=400,apad=pad_dur=0.5", output); };
const speak = (sentences, ears, extra) => speakAll({ voice: { provider: "magpie", voice: "John" }, lang: "en", sentences, cache: path.join(dir, "cache"), work: dir, dictionary: [], log: () => {}, engine, ears, ...extra });

test("a good take is kept, trimmed and never spoken again", async () => {
  const first = await speak(["One pod.", "Two pods."], () => ["one pod", "two pods"]);
  assert.equal(said.length, 2);
  assert.ok(first.every((t) => t.off === 0 && t.tries === 1 && Math.abs(t.duration - 0.68) < 0.12), JSON.stringify(first));
  const again = await speak(["One pod.", "Three pods."], () => ["three pods"]);
  assert.deepEqual(said.slice(2), ["three pods".replace("three", "Three") + "."], "only the new sentence is spoken");
  assert.equal(again[0].file, first[0].file);
});

test("a bad take is made again, three times at most, and the best one is kept", async () => {
  said.length = 0;
  const heard = ["nothing like it", "we use four pots now", "we use four"];
  const [take] = await speak(["We use four pods now."], () => [heard[said.length - 1]]);
  assert.deepEqual([said.length, take.tries, take.heard], [2, 2, "we use four pots now"]);
  said.length = 0;
  const [bad] = await speak(["We never hear this."], () => ["no"]);
  assert.deepEqual([said.length, bad.tries], [3, 3]);
  assert.ok(bad.off > 0.2, "and the report can say so");
});

test("your own recordings are used in order, and the missing ones are listed with their text", async () => {
  const own = { voice: { provider: "recorded", voice: "me" }, engine: undefined, recordings: dir };
  await assert.rejects(speak(["First *one*.", "Second one."], () => [], own), /me\.en-001\.wav {2}First one\.\n {2}me\.en-002\.wav {2}Second one\./);
  const record = (n, hz) => ffmpeg("-f", "lavfi", "-i", `sine=${hz}:d=0.7`, path.join(dir, `me.en-00${n}.wav`));
  record(1, 200); record(2, 300);
  const heard = () => ["first one", "second one"];
  const takes = await speak(["First *one*.", "Second one."], heard, own);
  assert.ok(takes.every((t) => t.off === 0 && Math.abs(t.duration - 0.7) < 0.1));
  record(1, 250);
  const again = await speak(["First *one*.", "Second one."], () => ["first one"], own);
  assert.deepEqual(again.map((t, i) => t.file === takes[i].file), [false, true], "a new recording replaces only itself");
});

test("a paid voice needs its own key and says what it costs", async () => {
  const { AZURE_SPEECH_KEY: key, ...rest } = process.env;
  delete process.env.AZURE_SPEECH_KEY;
  await assert.rejects(speak(["A new sentence."], () => [], { voice: { provider: "azure", voice: "vi-VN-NamMinhNeural" }, engine: undefined }), /AZURE_SPEECH_KEY.*free provider magpie/s);
  if (key) process.env.AZURE_SPEECH_KEY = key;
  assert.deepEqual(estimateCost("azure", ["a".repeat(1000)]), { characters: 1000, dollars: 0.015 });
  assert.equal(estimateCost("magpie", ["a".repeat(1000)]).dollars, 0);
});
