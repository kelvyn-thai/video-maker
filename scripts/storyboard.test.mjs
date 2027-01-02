// The rules of a storyboard, the timing that follows from the narration, and the styles.
import test from "node:test";
import assert from "node:assert/strict";
import { FPS } from "../src/timeline.js";
import { parseStoryboard } from "../studio/storyboard.js";
import { contrast, PLATFORMS, STYLES } from "../studio/styles.js";
import { captionsOf, cues, GAP, LEAD, sceneTime } from "../studio/time.js";

const scene = (extra = {}) => JSON.parse(JSON.stringify({ id: "one", kind: "title", from: ["docs"], say: { en: ["A *pod* runs."], vi: ["Một *pod* chạy."] }, lines: [{ en: "Pod", vi: "Pod" }], ...extra })); // as read from a file, so undefined means left out
const board = (scenes = [scene()], extra = {}) => ({ version: 1, style: "modern-tech", title: "T", voices: { en: { provider: "magpie", voice: "John" }, vi: { provider: "magpie", voice: "John" } }, sources: [{ id: "docs", where: "https://kubernetes.io/docs" }], scenes, ...extra });
const refused = (value, pattern, options) => assert.throws(() => parseStoryboard(value, options), pattern);

test("a valid storyboard is accepted, and one message lists every problem", () => {
  assert.equal(parseStoryboard(board()).scenes.length, 1);
  assert.throws(() => parseStoryboard(board([scene({ from: ["nope"] }), scene({ from: undefined })])), (e) => /source "nope" is not listed/.test(e.message) && /this id is used twice/.test(e.message) && /needs "from"/.test(e.message));
});

test("a claim needs a source, and a source is a link or a part of a recording", () => {
  refused(board([scene({ from: undefined })]), /says something, so it needs "from"/);
  refused(board(undefined, { sources: [{ id: "docs", where: "trust me" }] }), /is a https link, or/);
  parseStoryboard(board(undefined, { sources: [{ id: "docs", where: "career.mp4 0-25.5" }] }));
  refused(board(undefined, { sources: [{ id: "docs", where: "../secret.mp4 0-25" }] }), /is a https link, or/);
});

test("languages stay equal, and a missing one is named", () => {
  refused(board([scene({ say: { en: ["One.", "Two."], vi: ["Một."] } })]), /2 en and 1 vi sentences/);
  refused(board([scene({ lines: [{ en: "Pod" }] })]), /has no vi text/);
  refused(board([scene({ kind: "terminals", lines: undefined, windows: [{ title: "T", lines: [{ cmd: {} }] }] })]), /scenes\[0\] "one"/);
  parseStoryboard(board([scene({ lines: [{ en: "Pod" }], say: { en: ["A pod."] } })]), { languages: ["en"] });
  refused(board([scene({ say: { vi: ["Một pod."] } })]), /has no en narration/, { languages: ["en"] });
  refused(board(undefined, { voices: {} }), /voices\.en: choose a voice/);
});

test("nothing can appear with a sentence that does not exist, and edges need their nodes", () => {
  refused(board([scene({ kind: "steps", lines: undefined, title: "S", items: [{ label: "a", on: 2 }, { label: "b" }] })]), /sentence 2, but there are only 1/);
  refused(board([scene({ kind: "flow", lines: undefined, nodes: [{ id: "a", label: "a", col: 0, row: 0 }, { id: "b", label: "b", col: 1, row: 0 }], edges: [{ from: "a", to: "c" }] })]), /edge names "c"/);
  refused(board([scene({ kind: "flow", lines: undefined, nodes: [{ id: "a", label: "a", col: 0, row: 0 }, { id: "a", label: "b", col: 1, row: 0 }], edges: [{ from: "a", to: "a" }] })]), /two nodes have the same id/);
  refused(board([scene({ kind: "footage", lines: undefined, video: "ckad", start: 5, end: 5 })]), /must end after it starts/);
});

test("private text is refused anywhere, and the message does not repeat it", () => {
  const key = ["ghp", "_", "a".repeat(36)].join(""); // put together here, so that no credential pattern is in the repository
  for (const [text, what] of [[key, "a credential"], ["me@example.com", "an email address"], ["/Users/someone/work", "a home folder"], ["http://192.168.1.4", "a private network address"]]) {
    assert.throws(() => parseStoryboard(board([scene({ lines: [text] })])), (e) => e.message.includes(what) && !e.message.includes(text));
  }
  refused(board([scene({ say: { en: ["At Acme we did it."], vi: ["Ở Acme."] } })]), /a term from private-terms/, { privateTerms: ["acme"] });
});

test("a voice is a name, never a path", () => {
  refused(board(undefined, { voices: { en: { provider: "magpie", voice: "../me.wav" }, vi: { provider: "magpie", voice: "John" } } }), /never a path/);
});

test("picture, captions and effects follow the measured narration", () => {
  const long = scene({ say: { en: ["A *pod* runs.", "It can *also stop.*"], vi: ["a", "b"] }, kind: "steps", title: "S", items: [{ label: "a", on: 1 }, { label: "b", on: 2 }] });
  const time = sceneTime(long, "en", [2, 3]);
  assert.deepEqual(time.sentences.map((s) => [s.start, s.end]), [[LEAD, LEAD + 2], [LEAD + 2 + GAP, LEAD + 5 + GAP]]);
  assert.ok(time.frames / FPS > LEAD + 5 + GAP && time.frames % 2 === 0);
  assert.deepEqual(time.words.filter((w) => w.strong).map((w) => w.text), ["pod", "also", "stop."]);
  assert.ok(time.words.every((w, i) => w.endMs > w.startMs && (!i || w.startMs >= time.words[i - 1].endMs)), "words never overlap");
  const list = cues(long, "en", time, false);
  assert.ok(list.some((c) => c.sound === "pop" && Math.abs(c.at - (time.sentences[1].start - 0.12)) < 0.01), "the second item sounds with the second sentence");
  assert.ok(list.every((c) => c.at >= 0 && c.at < time.frames / FPS));
  // A slower voice moves the same scene, without touching the other language.
  assert.ok(sceneTime(long, "en", [3, 3]).frames > time.frames);
});

test("captions keep phrases together and leave no word alone", () => {
  const say = ["Và một cái để ghi nháp, kèm danh sách câu hỏi.", "Một lệnh là thấy các pod đang có.", "Dễ."];
  const time = sceneTime(scene({ say: { vi: say } }), "vi", [3, 2, 0.5]);
  const shown = captionsOf(time.words, 34);
  assert.deepEqual(shown.map((c) => c.text), ["Và một cái để ghi nháp,", "kèm danh sách câu hỏi.", "Một lệnh là thấy các pod đang có.", "Dễ."]);
  assert.equal(shown.map((c) => c.text).join(" "), say.join(" "));
  assert.ok(shown.every((c, i) => c.endMs > c.startMs && (!i || c.startMs >= shown[i - 1].endMs)));
  assert.deepEqual(captionsOf([], 34), []);
});

test("every style can be read on every surface", () => {
  for (const [name, s] of Object.entries(STYLES)) {
    for (const ground of [s.ground, s.ground2, s.panel, s.panelHead]) {
      assert.ok(contrast(s.ink, ground) >= 7, `${name}: text on ${ground}`);
      for (const key of ["muted", "accent", "second", "good", "warn"]) assert.ok(contrast(s[key], ground) >= 4.5, `${name}: ${key} on ${ground} is ${contrast(s[key], ground).toFixed(2)}`);
    }
    for (const key of ["accent", "good", "warn"]) assert.ok(contrast(s.onAccent, s[key]) >= 4.5, `${name}: text on ${key}`);
  }
  for (const p of Object.values(PLATFORMS)) assert.ok(p.type.caption / p.width >= 0.022 && p.safe.top + p.safe.bottom + p.captions < p.height / 2);
});
