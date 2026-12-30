import test from "node:test";
import assert from "node:assert/strict";
import { FORMATS, SAFE, captionPages, frameAt, intersectRanges, keepsFromSilences, outputFrame, remapCaptions, timeWords, totalFrames } from "../src/timeline.js";

test("silences are cut with padding, including at the ends", () => {
  assert.deepEqual(keepsFromSilences([[0, 2], [5, 8], [9, 10]], 10), [[1.75, 5.25], [7.75, 9.25]]);
  assert.deepEqual(keepsFromSilences([], 4), [[0, 4]]);
});

test("a silence is cut only where the picture is also still", () => {
  assert.deepEqual(intersectRanges([[2, 10]], [[0, 4], [5, 5.5], [8, 12]], 1.2), [[2, 4], [8, 10]]);
  assert.deepEqual(intersectRanges([[0, 6]], [], 1.2), []);
});

test("captions move to output time and cut words disappear", () => {
  const word = (text, startMs, endMs) => ({ text, startMs, endMs });
  const out = remapCaptions([word("a", 2000, 2400), word("cut", 4000, 4400), word("b", 6000, 6400)], [[2, 3], [6, 7]]);
  assert.deepEqual(out.map((c) => [c.text, c.startMs]), [["a", 0], ["b", 1000]]);
});

test("a source moment maps to its output frame, or to nothing when it was cut", () => {
  const keeps = [[2, 4], [10, 12]];
  assert.equal(outputFrame([10, 12], keeps), 60 + 30);
  assert.equal(outputFrame([5, 9], keeps), null);
  assert.equal(outputFrame([11.99, 12], keeps), totalFrames(keeps) - 1);
});

const source = { width: 1600, height: 1000 };
test("a landscape zoom keeps the picture covering the view", () => {
  const f = frameAt({ source, view: { width: 1600, height: 1000 }, focus: [], t: 5, zooms: [{ start: 3, end: 8, x: 1, y: 0, scale: 2 }] });
  assert.deepEqual(f, { width: 3200, height: 2000, left: -1600, top: 0 });
});

test("a portrait focus area is fully visible and clear of the app's buttons, wherever it is", () => {
  const view = { width: 1080, height: 782, left: SAFE.left, right: SAFE.right };
  for (const width of [0.1, 0.3, 0.6, 1]) for (const height of [0.1, 0.5, 1]) for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) {
    const region = { start: 0, end: 9, width, height, x: x * (1 - width), y: y * (1 - height) };
    const f = frameAt({ source, view, zooms: [], focus: [region], t: 4 });
    const left = f.left + region.x * f.width;
    const top = f.top + region.y * f.height;
    assert.ok(left >= SAFE.left - 0.01 && left + width * f.width <= FORMATS.portrait.width - SAFE.right + 0.01, JSON.stringify(region));
    assert.ok(top >= -0.01 && top + height * f.height <= view.height + 0.01, JSON.stringify(region));
  }
});

test("framing moves smoothly between focus areas, and a clip opens on its area", () => {
  const view = { width: 1080, height: 782, left: 0, right: 0 };
  const focus = [{ start: 2, end: 5, x: 0, y: 0, width: 0.5, height: 0.5 }, { start: 5, end: 8, x: 0.5, y: 0.5, width: 0.5, height: 0.5 }];
  const at = (t, clipStart = 0) => frameAt({ source, view, zooms: [], focus, t, clipStart });
  assert.deepEqual(at(5), at(4.99));
  assert.notDeepEqual(at(5.3), at(5));
  assert.deepEqual(at(5.7), at(7));
  assert.deepEqual(at(5.1, 5.1), at(7));
  assert.equal(at(1).width, 1080);
  assert.deepEqual(at(9), at(1));
});

test("without a focus area the whole portrait picture stays between the side margins", () => {
  const view = { width: 1080, height: 782, left: SAFE.left, right: SAFE.right };
  const f = frameAt({ source, view, zooms: [], focus: [], t: 1 });
  assert.equal(f.left, SAFE.left);
  assert.equal(f.left + f.width, FORMATS.portrait.width - SAFE.right);
});

test("a clip that starts inside a zoom opens zoomed in", () => {
  const args = { source, view: source, focus: [], zooms: [{ start: 12, end: 18, x: 0.5, y: 0.5, scale: 2 }] };
  assert.equal(frameAt({ ...args, t: 12.1, clipStart: 12.1 }).width, 3200);
  assert.ok(frameAt({ ...args, t: 12.1, clipStart: 10 }).width < 3200);
});

test("captions do not drift from the picture over many cuts", () => {
  const keeps = Array.from({ length: 100 }, (_, i) => [i * 3, i * 3 + 2.015]);
  const words = keeps.map(([a]) => ({ text: "w", startMs: a * 1000, endMs: a * 1000 + 300 }));
  const out = remapCaptions(words, keeps);
  let frame = 0;
  keeps.forEach((k, i) => {
    assert.ok(Math.abs(out[i].startMs - (frame / 30) * 1000) < 1, `clip ${i}`);
    frame += Math.round(k[1] * 30) - Math.round(k[0] * 30);
  });
  assert.equal(frame, totalFrames(keeps));
});

test("captions break at sentences, pauses and the length limit, and do not stay through silence", () => {
  const w = (text, startMs, endMs) => ({ text: ` ${text}`, startMs, endMs });
  const pages = captionPages([w("Hello", 0, 300), w("there.", 300, 600), w("Now", 650, 900), w("wait", 5000, 5200), w("something", 5200, 5600), w("long", 5600, 5900)], 14);
  assert.deepEqual(pages.map((p) => p.text), ["Hello there.", "Now", "wait something", "long"]);
  assert.deepEqual(pages.map((p) => p.endMs), [650, 1300, 5600, 6300]);
});

test("words are timed from when they were heard and from the pauses around them", () => {
  const words = timeWords([{ text: "one", heard: 0.4 }, { text: "video.", heard: 1.0 }, { text: "Next", heard: 3.5 }], [[1.2, 3.1]]);
  assert.deepEqual(words.map((x) => [x.startMs, x.endMs]), [[0, 400], [400, 1200], [3100, 3500]]);
});
