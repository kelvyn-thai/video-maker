// The repository is public: no media and no credentials may be tracked.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const files = execFileSync("git", ["ls-files", "-z"], { cwd: root }).toString().split("\0").filter((f) => f && fs.existsSync(path.join(root, f)));

test("no recording, render or other media is tracked", () => {
  assert.deepEqual(files.filter((f) => /\.(mp4|m4v|mov|mkv|avi|webm|wmv|mpe?g|mts|3gp|flv|wav|mp3|m4a|aac|flac|ogg|opus|aiff|srt|jpe?g|png|gif)$/i.test(f)), []);
  assert.deepEqual(files.filter((f) => /(^|\/)(raw|results|sources|\.env)(\/|$)/i.test(f)), []);
});

test("no credential is tracked", () => {
  // shortcut: known key formats only, use a real scanner if other services are added.
  const secret = /AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{40}|sk-[A-Za-z0-9_-]{32}|xox[abprs]-[\w-]{20}|npm_[A-Za-z0-9]{36}|AIza[\w-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
  assert.deepEqual(files.filter((f) => secret.test(fs.readFileSync(path.join(root, f), "utf8"))), []);
});
