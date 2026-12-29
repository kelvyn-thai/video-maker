import test from "node:test";
import assert from "node:assert/strict";
import { keepsFromSilences, remapCaptions, frameAt } from "../src/timeline.js";

test("silences are cut with padding, including at the ends", () => {
  assert.deepEqual(keepsFromSilences([[0, 2], [5, 8], [9, 10]], 10), [[1.75, 5.25], [7.75, 9.25]]);
  assert.deepEqual(keepsFromSilences([], 4), [[0, 4]]);
});

test("captions move to output time and cut words disappear", () => {
  const word = (text, startMs, endMs) => ({ text, startMs, endMs });
  const out = remapCaptions([word("a", 2000, 2400), word("cut", 4000, 4400), word("b", 6000, 6400)], [[2, 3], [6, 7]]);
  assert.deepEqual(out.map((c) => [c.text, c.startMs]), [["a", 0], ["b", 1000]]);
});

test("zoom keeps the picture covering the viewport", () => {
  const args = { source: { width: 1600, height: 1000 }, view: { width: 1080, height: 1350 }, fit: "cover" };
  const f = frameAt({ ...args, t: 5, zooms: [{ start: 3, end: 8, x: 1, y: 0, scale: 2 }] });
  assert.equal(f.height, 2700);
  assert.equal(f.left, 1080 - f.width);
  assert.equal(f.top, 0);
});
