import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { approvalBlocker, approvalHash, approvedVideo, audioNotes, fresh, lock, outputState, rawFile, save, sha256, sha256File, videoName } from "./media.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-test-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const raw = path.join(dir, "raw");
fs.mkdirSync(raw);
fs.mkdirSync(path.join(dir, "raw-other"));
fs.writeFileSync(path.join(raw, "demo.mp4"), "x");
fs.writeFileSync(path.join(dir, "secret.mp4"), "x");
fs.writeFileSync(path.join(dir, "raw-other/a.mp4"), "x");
fs.symlinkSync("../secret.mp4", path.join(raw, "link.mp4"));
fs.symlinkSync("..", path.join(raw, "up"));

test("only files that really are inside raw/ are accepted", () => {
  assert.equal(rawFile(dir, "demo.mp4"), fs.realpathSync(path.join(raw, "demo.mp4")));
  for (const bad of ["../secret.mp4", "../raw-other/a.mp4", "link.mp4", "up/secret.mp4", path.join(raw, "demo.mp4"), "missing.mp4", ".", ".."]) {
    assert.throws(() => rawFile(dir, bad), /Recordings must be files inside/, bad);
  }
});

test("result names cannot contain a path", () => {
  assert.equal(videoName("../../a b.mp4"), "a-b");
  assert.equal(videoName(".."), "-");
  assert.equal(videoName("Bài học.mov"), "Bài-học");
});

test("saving replaces a link instead of writing through it", () => {
  const link = path.join(dir, "out.json");
  fs.symlinkSync(path.join(dir, "secret.mp4"), link);
  save(link, "new");
  assert.equal(fs.readFileSync(path.join(dir, "secret.mp4"), "utf8"), "x");
  assert.equal(fs.readFileSync(link, "utf8"), "new");
});

test("a tool cannot write through a link left at an output path", () => {
  const link = path.join(dir, "tool.mp4");
  fs.symlinkSync(path.join(raw, "demo.mp4"), link);
  fs.writeFileSync(fresh(link), "new");
  assert.equal(fs.readFileSync(path.join(raw, "demo.mp4"), "utf8"), "x");
});

test("two commands cannot work on one video, and a dead one does not block", () => {
  const file = path.join(dir, "v-lock");
  lock(file);
  assert.throws(() => lock(file), /another command/);
  fs.writeFileSync(file, "999999");
  lock(file);
  assert.equal(fs.readFileSync(file, "utf8"), String(process.pid));
});

test("changing any approved part changes the approval hash", () => {
  const parts = { source: "1", input: "2", edit: "3", captions: "4", template: "5" };
  for (const key of Object.keys(parts)) assert.notEqual(approvalHash({ ...parts, [key]: "x" }), approvalHash(parts));
});

test("an agent or a script cannot approve", () => {
  const person = { isTTY: true };
  assert.match(approvalBlocker({ CLAUDECODE: "1" }, person, person), /AI agent/);
  assert.match(approvalBlocker({}, {}, person), /interactive terminal/);
  assert.equal(approvalBlocker({}, person, person), null);
});

test("finished outputs are skipped and other files are never overwritten", () => {
  const files = { mp4: path.join(dir, "o.mp4"), srt: path.join(dir, "o.srt") };
  const record = { hash: "h", mp4: sha256("video"), srt: sha256("text") };
  assert.equal(outputState(files, undefined, "h"), "render");
  fs.writeFileSync(files.srt, "text");
  assert.equal(outputState(files, record, "h"), "render"); // stopped between the two files
  fs.writeFileSync(files.mp4, "video");
  assert.equal(sha256File(files.mp4), record.mp4);
  assert.equal(outputState(files, record, "h"), "skip");
  assert.equal(outputState(files, record, "newer"), "blocked");
  assert.equal(outputState(files, undefined, "h"), "blocked");
  assert.equal(outputState(files, { ...record, hash: undefined, replacing: "newer" }, "newer"), "render"); // stopped while replacing
  assert.equal(outputState(files, { replacing: "newer", mp4: record.mp4 }, "newer"), "blocked"); // the other file is new
  assert.equal(outputState(files, { replacing: "newer" }, "newest"), "blocked");
  fs.writeFileSync(files.srt, "edited by hand");
  assert.equal(outputState(files, record, "h"), "blocked");
});

test("sound problems are named", () => {
  assert.match(audioNotes(null)[0], /no audio track/);
  assert.match(audioNotes({ input_i: -Infinity, input_tp: -Infinity })[0], /silent/);
  assert.match(audioNotes({ input_i: -45, input_tp: -20 })[0], /very quiet/);
  assert.match(audioNotes({ input_i: -10, input_tp: 0.5 })[0], /distorted/);
  assert.deepEqual(audioNotes({ input_i: -17, input_tp: -2 }), []);
});

test("footage comes only from a video that render delivered, and only while it is unchanged", () => {
  const results = path.join(dir, "results");
  fs.mkdirSync(results);
  const file = path.join(results, "demo-landscape.mp4");
  assert.throws(() => approvedVideo(results, "demo", "landscape"), /no approved landscape video/);
  fs.writeFileSync(file, "video");
  assert.throws(() => approvedVideo(results, "demo", "landscape"), /no approved landscape video/, "a file alone proves nothing");
  save(path.join(results, "demo-renders.json"), { landscape: { replacing: "h", mp4: sha256File(file) } });
  assert.throws(() => approvedVideo(results, "demo", "landscape"), /no approved landscape video/, "an interrupted replacement proves nothing");
  save(path.join(results, "demo-renders.json"), { landscape: { hash: "h", mp4: sha256File(file) } });
  assert.deepEqual(approvedVideo(results, "demo", "landscape"), { file, sha256: sha256File(file) });
  assert.throws(() => approvedVideo(results, "demo", "portrait"), /no approved portrait video/);
  assert.throws(() => approvedVideo(results, "../demo", "landscape"), /not a video name/);
  fs.writeFileSync(file, "other");
  assert.throws(() => approvedVideo(results, "demo", "landscape"), /not the file that was approved/);
});
