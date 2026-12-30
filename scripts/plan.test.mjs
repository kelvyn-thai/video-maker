import test from "node:test";
import assert from "node:assert/strict";
import { openPrivacyIssues, parsePlan } from "../src/plan.js";

const actual = { width: 1600, height: 1000, duration: 120 };
const good = () => ({
  version: 2,
  source: { file: "demo.mp4", sha256: "a".repeat(64), ...actual },
  privacy: {
    reviewed: true,
    findings: [{ start: 10, end: 12, where: "screen", note: "email address", resolution: "redacted" }],
    redactions: [{ start: 9, end: 13, x: 0.1, y: 0.1, width: 0.2, height: 0.1, mode: "box" }],
  },
  landscape: { keeps: [[0, 20], [30, 120]], zooms: [{ start: 1, end: 4, x: 0.5, y: 0.5, scale: 2 }] },
  portrait: { topic: "Deploy", keeps: [[5, 20], [40, 60]], zooms: [], focus: [{ start: 5, end: 20, x: 0, y: 0, width: 0.6, height: 0.5 }] },
});
const words = [{ text: "hi", startMs: 0, endMs: 400, timestampMs: null, confidence: null }];
const rejects = (change, message, transcript = words) => {
  const plan = good();
  change(plan);
  assert.throws(() => parsePlan(plan, transcript, actual), (e) => { assert.match(e.message, message); return true; });
};

test("a good plan with two independent edits is accepted", () => {
  const { plan } = parsePlan(good(), words, actual);
  assert.notDeepEqual(plan.landscape.keeps, plan.portrait.keeps);
  assert.ok(parsePlan({ ...good(), portrait: null }, words, actual));
});

test("bad timelines are rejected with the field name", () => {
  rejects((p) => { p.landscape.keeps = []; }, /landscape\.keeps: nothing to keep/);
  rejects((p) => { p.landscape.keeps = [[3, 2]]; }, /landscape\.keeps\[0\]: must end/);
  rejects((p) => { p.landscape.keeps = [[1, 1.01]]; }, /at least one frame/);
  rejects((p) => { p.landscape.keeps = [[0, 5], [4, 9]]; }, /landscape\.keeps\[1\]: overlaps/);
  rejects((p) => { p.landscape.keeps = [[0, 500]]; }, /recording is 120\.00s long/);
  rejects((p) => { p.landscape.keeps = [[0, 120 + 1 / 30]]; }, /recording is/);
  rejects((p) => { p.landscape.keeps = [[-1, 5]]; }, /landscape\.keeps\[0\]\[0\]/);
  rejects((p) => { p.landscape.keeps = [["0", 5]]; }, /landscape\.keeps\[0\]\[0\]/);
  rejects((p) => { p.landscape.keeps = [[0, null]]; }, /landscape\.keeps\[0\]\[1\]/);
});

test("bad zooms, focus areas and unknown fields are rejected", () => {
  rejects((p) => { p.landscape.zooms[0].scale = 9; }, /landscape\.zooms\[0\]\.scale/);
  rejects((p) => { p.landscape.zooms[0].scale = 0.5; }, /scale/);
  rejects((p) => { p.landscape.zooms[0].x = 2; }, /landscape\.zooms\[0\]\.x/);
  rejects((p) => { p.landscape.zooms.push({ start: 3, end: 6, x: 0, y: 0, scale: 2 }); }, /landscape\.zooms\[1\]: overlaps/);
  rejects((p) => { p.portrait.focus[0].x = 0.8; }, /portrait\.focus\[0\]: reaches outside/);
  rejects((p) => { p.portrait.zooms = [{ start: 18, end: 22, x: 0, y: 0, scale: 2 }]; }, /portrait\.zooms: a zoom runs during a focus area at 18s/);
  rejects((p) => { p.source.duration = 200; }, /source\.duration/);
  rejects((p) => { p.portrait.focus[0].width = 0.01; }, /at least 0\.1/);
  rejects((p) => { p.video = "../../escaped.mp4"; }, /video/);
  rejects((p) => { p.source.width = 10; }, /source\.width/);
  rejects((p) => { p.version = 1; }, /older version/);
  assert.throws(() => parsePlan({ video: "input.mp4", keeps: [] }, words, actual), /older version/);
  assert.throws(() => parsePlan(null, words, actual));
});

test("highlights and step headers are checked, and old plans without them still work", () => {
  assert.deepEqual(parsePlan(good(), words, actual).plan.landscape.steps, []);
  const box = { start: 6, end: 8, x: 0.1, y: 0.1, width: 0.2, height: 0.1 };
  rejects((p) => { p.landscape.highlights = [box, { ...box, start: 7, end: 9 }]; }, /landscape\.highlights\[1\]: overlaps/);
  rejects((p) => { p.portrait.highlights = [{ ...box, x: 0.7 }]; }, /portrait\.highlights\[0\]: is partly outside the focus area/);
  rejects((p) => { p.portrait.steps = [{ start: 5, end: 9, title: "x".repeat(41) }]; }, /portrait\.steps\[0\]\.title/);
  rejects((p) => { p.profile = "finance"; }, /profile/);
});

test("the short must be 30 to 60 seconds unless the plan says otherwise", () => {
  rejects((p) => { p.portrait.keeps = [[0, 10]]; }, /short is 10\.0s/);
  rejects((p) => { p.portrait.keeps = [[0, 90]]; }, /short is 90\.0s/);
  const plan = good();
  Object.assign(plan.portrait, { keeps: [[0, 10]], allowAnyLength: true });
  assert.ok(parsePlan(plan, words, actual));
});

test("captions are checked, also when one format has its own", () => {
  rejects(() => {}, /captions\.json\[0\]: ends before/, [{ ...words[0], endMs: -0, startMs: 5 }]);
  rejects(() => {}, /after the recording/, [{ ...words[0], endMs: 999999 }]);
  rejects((p) => { p.portrait.captions = [{ ...words[0], startMs: 9 }, words[0]]; }, /portrait\.captions\[1\]: starts before/);
});

test("a finding must really be resolved", () => {
  rejects((p) => { p.privacy.redactions = []; }, /findings\[0\]: marked as redacted, but no redaction/);
  rejects((p) => { p.privacy.redactions[0].end = 11; }, /no redaction covers/);
  rejects((p) => { p.privacy.findings[0].resolution = "cut"; }, /marked as cut, but 10s to 12s/);
  rejects((p) => { p.portrait = null; p.privacy.findings[0] = { ...p.privacy.findings[0], start: 20, end: 30.04, resolution: "cut" }; p.landscape.keeps[1][0] = 30.04; }, /marked as cut, but 30\.03s/);
  rejects((p) => { p.privacy.findings[0].resolution = "accepted"; }, /needs a written "reason"/);
  rejects((p) => { p.privacy.findings[0].where = "audio"; }, /cut speech instead/);
  const plan = good();
  plan.privacy.findings[0].resolution = "open";
  plan.privacy.reviewed = false;
  assert.equal(openPrivacyIssues(parsePlan(plan, words, actual).plan).length, 2);
  assert.deepEqual(openPrivacyIssues(good()), []);
});
