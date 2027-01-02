// The studio command end to end, with a real browser and real files, but without a voice: the scenes here are silent.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ffmpeg, probe } from "./ffmpeg.mjs";
import { sha256File } from "./media.mjs";
import { measure } from "./review.mjs";

const library = fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-studio-test-"));
test.after(() => fs.rmSync(library, { recursive: true, force: true }));
const at = (...parts) => path.join(library, ...parts);
const studio = (...args) => spawnSync(process.execPath, [path.join(import.meta.dirname, "studio.mjs"), ...args], { encoding: "utf8", env: { ...process.env, VIDEO_MAKER_MEDIA: library } });
const refused = (args, pattern) => { const r = studio(...args); assert.equal(r.status, 1, r.stdout + r.stderr); assert.match(r.stderr, pattern); };

const board = { version: 1, style: "modern-tech", title: "Test", voices: { vi: { provider: "magpie", voice: "John" } }, sfx: true, music: { track: "test" }, scenes: [
  { id: "one", kind: "title", seconds: 2, lines: ["Đường ống *dữ liệu*"] },
  { id: "two", kind: "steps", seconds: 2, title: "Các bước", items: [{ label: "Đọc đề" }, { label: "Kiểm tra" }] },
] };
const write = (value, id = "demo") => { fs.mkdirSync(at("projects"), { recursive: true }); fs.writeFileSync(at("projects", `${id}.json`), JSON.stringify(value)); };
const drawn = (r) => (r.stdout.match(/: drew "/g) ?? []).length;

test("wrong input is refused before anything is made", () => {
  refused(["check", "../demo"], /not a storyboard name/);
  refused(["check", "nope"], /is missing. Start one with/);
  refused(["explode", "demo"], /usage/);
  refused(["new", "demo", "--style", "toString"], /--style must be/);
  write(board);
  refused(["render", "demo", "--platform", "myspace"], /--platform must be one or more of tiktok/);
  refused(["check", "demo", "--preview"], /check does not take --preview/);
  refused(["review", "../secret.mp4"], /is not a file in/);
  refused(["render", "demo"], /music track "test" is not in/);
  write({ ...board, scenes: [{ id: "f", kind: "footage", seconds: 1, video: "career", start: 0, end: 1 }] }, "footage");
  refused(["check", "footage"], /no approved landscape video/);
  assert.equal(fs.existsSync(at("results", "demo-studio-lock")), false, "the lock is released");
});

test("a render is measured, kept, and only changed scenes are drawn again", () => {
  fs.mkdirSync(at("music"), { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "sine=440:d=2", at("music/a.wav"));
  ffmpeg("-f", "lavfi", "-i", "sine=660:d=14", at("music/b.wav"));
  const track = (id, loop = true) => ({ id, file: `${id === "test" ? "a" : "b"}.wav`, title: id, source: "test", license: "test", loop });
  const catalog = (loop) => fs.writeFileSync(at("music/catalog.json"), JSON.stringify({ tracks: [track("test"), track("other", loop)] }));
  catalog(true);
  write(board);
  const output = at("results/demo.vi-tiktok-preview.mp4");

  const first = studio("render", "demo", "--preview");
  assert.notEqual(first.status, 1, first.stderr);
  assert.equal(drawn(first), 2);
  const info = probe(output);
  assert.deepEqual([info.width, info.height, info.frames], [540, 960, 60]);
  const made = sha256File(output);
  const report = JSON.parse(fs.readFileSync(at("results/demo-report.json"), "utf8"));
  const result = Object.fromEntries(report.files[0].checks.map((c) => [c.name, c.ok]));
  for (const name of ["size", "frame rate", "length", "no black parts", "sound and picture are equally long", "true peak"]) assert.equal(result[name], true, name);

  const second = studio("render", "demo", "--preview");
  assert.equal(drawn(second), 0, "nothing changed, so nothing is drawn");

  write({ ...board, music: { track: "other" } });
  assert.equal(drawn(studio("render", "demo", "--preview")), 0, "other music redraws no picture");
  assert.notEqual(sha256File(output), made, "but the video has the new music");
  const mixes = () => fs.readdirSync(at("cache")).filter((f) => f.startsWith("mix-")).length;
  const before = mixes();
  catalog(false);
  studio("render", "demo", "--preview");
  assert.equal(mixes(), before + 1, "a track that now has to be made into a loop is mixed again");

  // As after an interrupted run: one scene is missing, and an unfinished file is left behind.
  const scenes = fs.readdirSync(at("cache")).filter((f) => f.startsWith("scene-"));
  fs.rmSync(at("cache", scenes[0]));
  fs.writeFileSync(at("cache", `${scenes[0]}.1.partial.mp4`), "half");
  assert.equal(drawn(studio("render", "demo", "--preview")), 1);

  write({ ...board, scenes: [board.scenes[0], { ...board.scenes[1], title: "Ba bước" }] });
  assert.equal(drawn(studio("render", "demo", "--preview")), 1, "one changed scene is drawn");

  const judged = [{ topic: "hook", score: 4, why: "test", by: "test", file: path.basename(output), sha256: sha256File(output) }];
  fs.writeFileSync(at("results/demo-judgment.json"), JSON.stringify(judged));
  const reported = () => { studio("render", "demo", "--preview", "--platform", "linkedin"); const r = JSON.parse(fs.readFileSync(at("results/demo-report.json"), "utf8")); return [r.files.length, r.judgments.length]; };
  assert.deepEqual(reported(), [2, 1], "the review of another version stays");

  const captions = at("results/demo.vi-tiktok-preview.srt");
  const written = fs.readFileSync(captions);
  fs.writeFileSync(captions, "corrected by hand");
  refused(["render", "demo", "--preview"], /\.srt exists and was not made by this command, or was edited/);
  assert.equal(fs.readFileSync(captions, "utf8"), "corrected by hand");
  fs.writeFileSync(captions, written);

  fs.appendFileSync(output, "edited");
  refused(["render", "demo", "--preview"], /was not made by this command, or was edited/);
  assert.deepEqual(reported(), [1, 0], "but not after that video was edited");
});

test("every kind of scene fits on every platform, in both languages", () => {
  // A delivered video, as render records it after a person approved the edit. This library is thrown away.
  fs.mkdirSync(at("results"), { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "testsrc=s=640x360:r=30:d=3", "-pix_fmt", "yuv420p", at("results/talk-landscape.mp4"));
  fs.writeFileSync(at("results/talk-renders.json"), JSON.stringify({ landscape: { hash: "approved", mp4: sha256File(at("results/talk-landscape.mp4")) } }));
  const t = (en, vi) => ({ en, vi });
  write({ ...board, music: null, voices: { en: { provider: "magpie", voice: "John" }, vi: { provider: "magpie", voice: "John" } }, scenes: [
    { id: "stat", kind: "stat", seconds: 1, title: t("Two *numbers*", "Hai *con số*"), items: [{ value: 96, suffix: "%", as: "ring", label: t("score", "điểm số"), mark: 66, markLabel: t("pass", "đậu") }, { value: 30, from: 120, max: 120, as: "timer", label: t("minutes left", "phút còn lại") }] },
    { id: "terminals", kind: "terminals", seconds: 1, windows: [1, 2, 3].map((n) => ({ title: `Terminal ${n}`, role: t("work", "làm bài"), lines: [{ cmd: "kubectl get pods --all-namespaces" }, { out: "No resources found" }] })) },
    { id: "sort", kind: "sort", seconds: 1, title: t("Sort them", "Chia nhóm"), columns: [{ label: t("Easy", "Dễ"), cards: ["1", "3", "4"] }, { label: t("Medium", "Trung bình"), cards: ["2", "5"], tone: "good" }, { label: t("Hard", "Khó"), note: t("later", "để sau"), cards: ["6"], tone: "warn" }] },
    { id: "steps", kind: "steps", seconds: 1, title: t("A long roadmap", "Lộ trình đầy đủ"), items: [1, 2, 3, 4, 5, 6].map((n) => ({ label: t(`Step number ${n}`, `Bước thứ ${n}`), tag: `LFS10${n}`, note: t("free", "miễn phí") })) },
    { id: "compare", kind: "compare", seconds: 1, title: t("Five parts", "Năm phần"), items: [20, 20, 15, 25, 20].map((value, n) => ({ label: t(`Domain ${n + 1}`, `Phần ${n + 1}`), value, unit: "%" })) },
    { id: "code", kind: "code", seconds: 1, title: t("One change", "Một thay đổi"), file: "deployment.yaml", lines: [{ text: "spec:" }, { text: "  replicas: 1", mark: "del" }, { text: "  replicas: 3", mark: "add" }, { text: "  strategy:", mark: "focus" }] },
    { id: "flow", kind: "flow", seconds: 1, title: t("A request", "Một request"), group: "Cluster", nodes: [{ id: "u", label: t("User", "Người dùng"), icon: "user", col: 0, row: 1 }, { id: "s", label: "Service", icon: "service", col: 1, row: 1 }, { id: "a", label: "Pod A", icon: "pod", col: 2, row: 0 }, { id: "b", label: "Pod B", icon: "pod", col: 2, row: 2 }], edges: [{ from: "u", to: "s" }, { from: "s", to: "a" }, { from: "s", to: "b" }] },
    { id: "repo", kind: "repo", seconds: 1, name: "owner/project", about: t("What it does, in one sentence", "Nó làm gì, trong một câu"), files: ["README.md", "docs/guide.md"], url: "github.com/owner/project", items: [{ label: t("20 tasks", "20 câu") }, { label: t("Free", "Miễn phí") }] },
    { id: "footage", kind: "footage", seconds: 1, video: "talk", start: 0.5, end: 2.5, title: t("For real", "Thực tế"), zoom: { x: 0.5, y: 0.5, scale: 1.5 } },
  ] }, "kinds");
  const r = studio("check", "kinds", "--platform", "tiktok,youtube,linkedin");
  assert.equal(r.status, 0, r.stderr);
  assert.equal((r.stdout.match(/Look at /g) ?? []).length, 6);
});

test("footage shows only the chosen part, and a video may be silent", () => {
  // One second each of red, green and blue. Only green is chosen, and the scene is longer than that.
  ffmpeg(...["red", "green", "blue"].flatMap((c) => ["-f", "lavfi", "-i", `color=${c}:s=640x360:r=30:d=1`]), "-filter_complex", "[0][1][2]concat=n=3,format=yuv420p", at("results/colors-landscape.mp4"));
  fs.writeFileSync(at("results/colors-renders.json"), JSON.stringify({ landscape: { hash: "approved", mp4: sha256File(at("results/colors-landscape.mp4")) } }));
  write({ ...board, music: null, sfx: false, scenes: [{ id: "part", kind: "footage", seconds: 3, video: "colors", start: 1, end: 2 }] }, "colors");
  const r = studio("render", "colors", "--preview", "--platform", "youtube");
  assert.equal(r.status === 1, false, r.stderr);
  const file = at("results/colors.vi-youtube-preview.mp4");
  for (const time of [0.8, 1.5, 2.6]) {
    ffmpeg("-ss", String(time), "-i", file, "-frames:v", "1", "-vf", "crop=100:100,scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", at("pixel"));
    const [red, green, blue] = fs.readFileSync(at("pixel"));
    assert.ok(green > 90 && red < 60 && blue < 60, `at ${time}s the picture is ${red}, ${green}, ${blue}`);
  }
  assert.match(fs.readFileSync(at("results/colors-report.md"), "utf8"), /silent, as planned \| pass/);
});

test("text that does not fit is reported with its scene, not delivered", () => {
  write({ ...board, scenes: [{ id: "long", kind: "title", seconds: 1, lines: Array(3).fill("Một tiêu đề dài đến mức không có điện thoại nào hiển thị nổi cả ba dòng như thế này") }] }, "long");
  refused(["check", "long"], /scene "long", tiktok, vi: .*(leaves its area|covers)/);
});

test("the measurements find real defects", () => {
  const file = at("bad.mp4");
  ffmpeg("-f", "lavfi", "-i", "color=black:s=320x180:r=30:d=6", "-f", "lavfi", "-i", "sine=300:d=6", "-af", "volume='if(lt(t,3),1,0)':eval=frame", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", file);
  const { checks, passed } = measure(file, { width: 640, height: 360, seconds: 9, captions: [{ text: "far too many letters for a moment this short", startMs: 0, endMs: 300 }] });
  assert.equal(passed, false);
  const failed = checks.filter((c) => !c.ok).map((c) => c.name);
  for (const name of ["size", "length", "no black parts", "no frozen parts over 4 s", "loudness", "no silence over 1.5 s", "captions can be read in time"]) assert.ok(failed.includes(name), `${name} should fail: ${failed}`);
  const broken = at("broken.mp4");
  fs.writeFileSync(broken, fs.readFileSync(file).subarray(0, 2000));
  assert.throws(() => measure(broken));
});
