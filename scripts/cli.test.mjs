// Runs the real command on generated clips. Needs FFmpeg; skipped without it. Never approves or renders a video.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sha256File } from "./media.mjs";

const bin = process.env.FFMPEG_DIR ?? "/opt/homebrew/opt/ffmpeg-full/bin";
const skip = fs.existsSync(`${bin}/ffmpeg`) ? false : "FFmpeg not found";
const library = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "video-maker-cli-")));
test.after(() => fs.rmSync(library, { recursive: true, force: true }));
fs.mkdirSync(path.join(library, "raw"));
const result = (file) => path.join(library, "results", file);
const agentKeys = ["CLAUDECODE", "CODEX_SANDBOX", "CODEX_THREAD_ID", "CURSOR_AGENT", "AI_AGENT"];

function cli(args, env = {}) {
  const base = { ...process.env, VIDEO_MAKER_MEDIA: library };
  for (const key of agentKeys) delete base[key];
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(import.meta.dirname, "video.mjs"), ...args], { encoding: "utf8", env: { ...base, ...env } });
  return { status, text: stdout + stderr };
}
const refused = (args, message, env) => {
  const { status, text } = cli(args, env);
  assert.equal(status, 1, text);
  assert.match(text, message);
  assert.doesNotMatch(text, /\n\s+at /, "no stack trace");
};
function clip(name, picture, sound) {
  const { status, stderr } = spawnSync(`${bin}/ffmpeg`, ["-v", "error", "-f", "lavfi", "-i", picture, ...(sound ? ["-f", "lavfi", "-t", "4", "-i", sound, "-c:a", "aac"] : []),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(library, "raw", name)], { encoding: "utf8" });
  assert.equal(status, 0, stderr);
}

test("the command line, end to end without approval", { skip }, async (t) => {
  const moving = "testsrc=s=640x400:r=30:d=4";
  clip("moving.mp4", moving, "anullsrc=r=44100:cl=mono");
  clip("still.mp4", "color=c=navy:s=640x400:r=30:d=4", "anullsrc=r=44100:cl=mono");
  clip("quiet.mp4", moving);
  const before = sha256File(path.join(library, "raw/moving.mp4"));

  await t.test("arguments", () => {
    refused([], /usage/);
    refused(["constructor", "x"], /usage/);
    refused(["propose", "moving.mp4", "--lng", "vi"], /Unknown option/);
    refused(["propose", "moving.mp4", "--lang", "xx"], /--lang must be/);
    refused(["check", "moving", "--replace"], /does not take --replace/);
    refused(["propose", "../results/x.mp4"], /Recordings must be files inside/);
    refused(["check", "../x"], /not a video name/);
    refused(["check", "nothing"], /Run propose first/);
  });
  await t.test("a missing tool is named", () => refused(["propose", "moving.mp4"], /not installed\. Run: npm run doctor/, { FFMPEG_DIR: "/nowhere" }));
  await t.test("silent activity is kept and a silent still picture is refused", () => {
    const { status, text } = cli(["propose", "moving.mp4"]);
    assert.equal(status, 0, text);
    assert.match(text, /audio track is silent/);
    assert.deepEqual(JSON.parse(fs.readFileSync(result("moving-edit.json"), "utf8")).landscape.keeps, [[0, 4]]);
    refused(["propose", "still.mp4"], /nothing to edit/);
    assert.match(cli(["propose", "quiet.mp4"]).text, /no audio track/);
  });
  await t.test("a plan is not overwritten, and --replace keeps a backup", () => {
    refused(["propose", "moving.mp4"], /exists\. Edit that plan/);
    assert.equal(cli(["propose", "moving.mp4", "--replace"]).status, 0);
    assert.equal(fs.readdirSync(path.join(library, "results")).filter((f) => f.startsWith("moving-edit-backup-")).length, 1);
  });
  await t.test("a swapped working copy is refused", () => {
    const own = fs.readFileSync(result("moving-input.mp4"));
    fs.copyFileSync(result("quiet-input.mp4"), result("moving-input.mp4"));
    refused(["check", "moving"], /not the working copy|not valid/);
    fs.writeFileSync(result("moving-input.mp4"), own);
  });
  await t.test("nothing renders or gets approved without a person", () => {
    refused(["render", "moving"], /not approved/);
    refused(["approve", "moving"], /interactive terminal/);
    refused(["approve", "moving"], /AI agent/, { CLAUDECODE: "1" });
    fs.writeFileSync(result("moving-approval.json"), JSON.stringify({ hash: "from another plan" }));
    refused(["render", "moving"], /changed after approval/);
  });
  await t.test("a language version needs its translation, and its own approval by a person", () => {
    refused(["localize", "moving"], /needs --lang/);
    refused(["check", "moving", "--lang", "vi"], /Run localize first/);
    assert.equal(cli(["localize", "moving", "--lang", "vi"]).status, 0);
    refused(["localize", "moving", "--lang", "vi"], /exists\. Edit it/);
    const script = JSON.parse(fs.readFileSync(result("moving.vi-script.json"), "utf8"));
    assert.equal(script.voice.voice, "Linh");
    script.landscape.steps = [{ source: "not in the edit", text: "x" }];
    fs.writeFileSync(result("moving.vi-script.json"), JSON.stringify(script));
    refused(["check", "moving", "--lang", "vi"], /other step titles/);
    refused(["approve", "moving", "--lang", "vi"], /AI agent/, { CLAUDECODE: "1" });
    refused(["render", "moving", "--lang", "xx"], /--lang must be/);
    assert.equal(cli(["localize", "moving", "--lang", "en"]).status, 0);
    assert.equal(JSON.parse(fs.readFileSync(result("moving.en-script.json"), "utf8")).voice.provider, "original");
  });
  await t.test("a refused check leaves the last check in place", () => {
    fs.writeFileSync(result("moving-check.json"), "{}");
    refused(["check", "moving.mp4"], /not a video name/);
    refused(["check", "moving", "--lang", "xx"], /--lang must be/);
    assert.ok(fs.existsSync(result("moving-check.json")));
  });
  await t.test("the built-in music is made once, and a saved voice is reused", () => {
    assert.equal(cli(["music"]).status, 0);
    const track = path.join(library, "music/sound-01.wav");
    const made = sha256File(track);
    assert.match(cli(["music"]).text, /exists, kept/);
    assert.equal(sha256File(track), made);
    fs.rmSync(path.join(library, "music/catalog.json")); // as after an interrupted run
    assert.match(cli(["music"]).text, /sound-01\.wav: listed/);
    assert.equal(cli(["preview", "--lang", "en", "--provider", "original", "--save"]).status, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(library, "voices.json"), "utf8")).en.provider, "original");
    refused(["preview", "--lang", "en", "--speed", "3"], /speed/);
  });
  await t.test("the recording is unchanged", () => assert.equal(sha256File(path.join(library, "raw/moving.mp4")), before));
});
