// Checks everything the pipeline needs and says how to fix what is missing. Changes nothing.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { MAGPIE, PIPER_VOICES, readCatalog } from "./audio.mjs";

const MODEL_SHA1 = { "ggml-large-v3-turbo.bin": "4af2b29d7ec73d781377bfd1758ca957a807e941" };
const output = (cmd, ...args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 }).toString();

export async function doctor({ root, library, FFMPEG, MODEL }) {
  let failed = 0;
  /** test returns a detail to show, or throws. */
  const check = async (name, fix, test) => {
    try {
      console.log(`ok       ${name}: ${await test()}`);
    } catch (e) {
      failed += 1;
      console.log(`MISSING  ${name}: ${e.code === "ENOENT" ? "not found" : e.message.split("\n")[0]}\n         fix: ${fix}`);
    }
  };
  const need = (condition, problem) => { if (!condition) throw new Error(problem); };

  const { engines } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  await check("Node", `install Node ${fs.readFileSync(path.join(root, ".node-version"), "utf8").trim()} (supported: ${engines.node})`, () => {
    const [low, high] = engines.node.match(/\d+/g).map(Number);
    const major = Number(process.versions.node.split(".")[0]);
    need(major >= low && major < high, `${process.version} is not supported`);
    return process.version;
  });
  await check("npm packages", "npm ci", () => {
    const wanted = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).dependencies;
    for (const [name, version] of Object.entries(wanted)) {
      const { version: installed } = JSON.parse(fs.readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8"));
      need(installed === version, `${name} is ${installed}, not ${version}`);
    }
    return `Remotion ${wanted.remotion}`;
  });
  await check("FFmpeg", "brew install ffmpeg-full, or set FFMPEG_DIR", () => {
    const filters = output(`${FFMPEG}/ffmpeg`, "-hide_banner", "-filters");
    for (const f of ["drawtext", "freezedetect", "silencedetect", "loudnorm"]) need(filters.includes(` ${f} `), `has no ${f} filter`);
    output(`${FFMPEG}/ffprobe`, "-version");
    return output(`${FFMPEG}/ffmpeg`, "-version").split(" ")[2];
  });
  await check("whisper-cli", "brew install whisper.cpp", () => {
    need(/--dtw/.test(output("sh", "-c", "whisper-cli --help 2>&1")), "not found, or too old for word timing");
    return "supports word timing";
  });
  await check("Whisper model", "download it again, see docs/setup.md, or set WHISPER_MODEL", async () => {
    const wanted = MODEL_SHA1[path.basename(MODEL)];
    fs.accessSync(MODEL, fs.constants.R_OK);
    if (!wanted) return `${path.basename(MODEL)}, checksum unknown`;
    const hash = createHash("sha1");
    for await (const chunk of fs.createReadStream(MODEL, { highWaterMark: 1 << 22 })) hash.update(chunk);
    need(hash.digest("hex") === wanted, "the file is damaged or incomplete");
    return `${path.basename(MODEL)}, checksum matches`;
  });
  await check("Headless Chrome", "npx remotion browser ensure", () => {
    const dir = path.join(root, "node_modules/.remotion/chrome-headless-shell");
    const binary = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).find((f) => /^(chrome-)?headless[-_]shell$/.test(path.basename(f)) && fs.statSync(f).isFile());
    need(binary, "not downloaded");
    return output(binary, "--version").trim();
  });
  await check("Media folder", `mkdir -p "${library}/raw" "${library}/results"`, () => {
    for (const d of ["raw", "results"]) fs.accessSync(path.join(library, d), d === "raw" ? fs.constants.R_OK : fs.constants.W_OK);
    need(!`${fs.realpathSync(library)}${path.sep}`.startsWith(`${fs.realpathSync(root)}${path.sep}`), "is inside the public repository");
    return library;
  });
  // Optional features: reported, never a failure.
  const optional = (name, how, test) => {
    try {
      console.log(`ok       ${name}: ${test()}`);
    } catch {
      console.log(`optional ${name}: not set up. ${how}`);
    }
  };
  optional("Background music", "node scripts/video.mjs music", () => {
    const { tracks } = readCatalog(path.join(library, "music"));
    need(tracks.length, "empty");
    return `${tracks.length} tracks`;
  });
  optional("macOS voices", "needs macOS; see docs/setup.md", () => {
    const list = output("say", "-v", "?");
    need(/ en_US /.test(list) && / vi_VN /.test(list), "missing");
    return "English and Vietnamese (personal, non-commercial use only)";
  });
  optional("Magpie voice", "see docs/studio.md. Without it, studio videos need another voice", () => output(MAGPIE, "--version").trim().split("\n")[0]);
  optional("Piper voices", "see docs/setup.md", () => {
    output(process.env.PIPER ?? "piper", "--help");
    const models = fs.readdirSync(PIPER_VOICES).filter((f) => f.endsWith(".onnx"));
    need(models.length, "no voice");
    return models.join(", ");
  });
  if (failed) throw new Error(`${failed} of the checks above failed`);
  console.log("Everything is ready.");
}
