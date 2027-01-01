import test from "node:test";
import assert from "node:assert/strict";
import { findFillers, findRepeats, judgePauses } from "./analyze.mjs";

const words = (text, step = 400) => text.split(" ").map((w, i) => ({ text: (i ? " " : "") + w, startMs: i * step, endMs: i * step + 300 }));

test("filler words are found in both languages, but never beside a command", () => {
  assert.deepEqual(findFillers(words("so um, we start")).map((f) => f.text), ["um,"]);
  assert.deepEqual(findFillers(words("thì ờ mình bắt đầu")).map((f) => f.text), ["ờ"]);
  assert.deepEqual(findFillers(words("run um kubectl get pods")), []);
  assert.deepEqual(findFillers(words("the -f um flag")), []);
  assert.deepEqual(findFillers(words("the umbrella is here")), []);
});

test("a sentence that starts again soon after is a possible second take", () => {
  const found = findRepeats(words("We open three windows now. We open three terminals now. Then we read."));
  assert.equal(found.length, 1);
  assert.match(found[0].text, /terminals/);
  assert.deepEqual(findRepeats(words("We open three windows now. Something else is here. We open three more.", 6000)), [], "too far apart");
});

test("a pause may be cut only where the picture is still", () => {
  assert.deepEqual(judgePauses([[1, 3], [5, 7]], [[0, 4], [5, 6]]).map((p) => p.protected), [false, true]);
});
