// Background music and narration: the music library, the text-to-speech providers and the FFmpeg mixing graphs.
// Music and voices live in the media folder, never in this public repository.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

const words = z.string().trim().min(1);
const catalogShape = z.strictObject({
  // A track without a source and a license cannot be used: only original or authorized music.
  tracks: z.array(z.strictObject({ id: words, file: words, title: words, source: words, license: words, loop: z.boolean().default(false), mood: words.optional(), bpm: z.number().positive().optional() })),
});
export const voiceShape = z.strictObject({
  provider: z.enum(["original", "say", "piper", "magpie"]),
  voice: z.string().regex(/^[\p{L}\p{N} _().-]+$/u, "use only letters, digits, spaces and _ ( ) . -").optional(),
  speed: z.number().min(0.8).max(1.3).default(1),
}).refine((v) => v.provider === "original" || v.voice, "this provider needs a \"voice\"");

export const DEFAULT_VOICE = { en: { provider: "say", voice: "Samantha", speed: 1 }, vi: { provider: "say", voice: "Linh", speed: 1 } };
export const SAY_LICENSE = "macOS system voices are licensed for personal, non-commercial use only (macOS license, \"System Voices\"). Use another provider for monetized or commercial videos.";
export const PIPER_VOICES = process.env.PIPER_VOICES ?? path.join(os.homedir(), ".cache/piper");
const PIPER = process.env.PIPER ?? "piper";
export const MAGPIE = process.env.MAGPIE ?? path.join(os.homedir(), ".cache/video-maker/nemo-speech/bin/nemo-speech");
// By number, because the model file of version 0.4.0 has the names in the wrong order.
export const MAGPIE_VOICES = { Aria: 0, Jason: 1, John: 2, Leo: 3, Sofia: 4 };
export const MAGPIE_LANGUAGES = { en: "en-US", vi: "vi-VN" };

export function readCatalog(musicDir) {
  const file = path.join(musicDir, "catalog.json");
  if (!fs.existsSync(file)) return { tracks: [] };
  const result = catalogShape.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!result.success) throw new Error(`${file} is not valid: ${result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return result.data;
}

/** The catalog entry and real path of a track. It must be a file inside the music folder. */
export function findTrack(musicDir, id) {
  const { tracks } = readCatalog(musicDir);
  const track = tracks.find((t) => t.id === id) ?? tracks.find((t) => t.mood === id); // "sound-01" or "calm"
  if (!track) throw new Error(`music track "${id}" is not in ${musicDir}/catalog.json. Tracks: ${tracks.map((t) => t.id).join(", ") || "none, run: node scripts/video.mjs music"}`);
  const file = path.join(musicDir, track.file);
  if (!fs.existsSync(file) || !fs.realpathSync(file).startsWith(fs.realpathSync(musicDir) + path.sep)) throw new Error(`${track.file} of track "${id}" must be a file inside ${musicDir}`);
  return { ...track, path: fs.realpathSync(file) };
}

/** Speak text into a 48 kHz mono WAV. ffmpeg is the runner the caller already uses. */
export function speak({ provider, voice, lang, seed = 1 }, text, output, { ffmpeg, work }) {
  const raw = path.join(work, provider === "say" ? "speech.aiff" : "speech.wav");
  fs.rmSync(raw, { force: true });
  const run = (cmd, args) => {
    try {
      execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      throw new Error(`${path.basename(cmd)} failed: ${e.code === "ENOENT" ? `it is not installed, so the ${provider} voice is unavailable` : e.stderr?.toString().trim().split("\n").at(-1) || e.message}`);
    }
  };
  if (provider === "say") {
    const script = path.join(work, "speech.txt"); // a file, so that text is never read as an option
    fs.writeFileSync(script, text);
    run("say", ["-v", voice, "-o", raw, "-f", script]);
  } else if (provider === "magpie") {
    if (!Object.hasOwn(MAGPIE_VOICES, voice)) throw new Error(`magpie has no voice "${voice}". Voices: ${Object.keys(MAGPIE_VOICES).join(", ")}`);
    const script = path.join(work, "speech.txt");
    fs.writeFileSync(script, text);
    run(MAGPIE, ["synthesize", "--quiet", "-i", script, "--language", MAGPIE_LANGUAGES[lang], "--speaker", String(MAGPIE_VOICES[voice]), "--seed", String(seed), "-o", raw, "--force"]);
  } else {
    const model = path.join(PIPER_VOICES, `${voice}.onnx`);
    if (!fs.existsSync(model)) throw new Error(`the Piper voice ${model} is not downloaded, see docs/setup.md`);
    run(PIPER, ["-m", model, "-f", raw, "--", text]);
  }
  if (!fs.existsSync(raw)) throw new Error(`the ${provider} voice "${voice}" made no sound file`);
  ffmpeg("-i", raw, "-ar", "48000", "-ac", "1", output);
}

/** Speeding speech up more than this is hard to follow. */
export const MAX_STRETCH = 1.25;

/**
 * Put each spoken segment at its own start. A segment that would run into the next one is spoken faster, and if that
 * is not enough it is reported, never cut off. Times are seconds in the finished video.
 */
export function fitNarration(segments, durations, speed, total) {
  const tooLong = [];
  const fitted = segments.map((s, i) => {
    const slot = (segments[i + 1]?.start ?? total) - s.start;
    const tempo = Math.max(speed, durations[i] / slot);
    if (tempo > speed * MAX_STRETCH + 1e-9) tooLong.push(`segment ${i + 1} at ${s.start}s: ${(durations[i] / speed).toFixed(1)}s of speech for ${slot.toFixed(1)}s of video; shorten the text`);
    return { start: s.start, tempo: +tempo.toFixed(4), end: +(s.start + durations[i] / tempo).toFixed(3), text: s.text };
  });
  return { fitted, tooLong };
}

/** One narration track, as long as the video, with every segment at its start. */
export function narrationArgs(files, fitted, total, output) {
  const chains = fitted.map((s, i) => `[${i}]atempo=${s.tempo},adelay=${Math.round(s.start * 1000)}:all=1[s${i}]`);
  const mix = `${fitted.map((_, i) => `[s${i}]`).join("")}amix=inputs=${fitted.length}:normalize=0:duration=longest,apad=whole_dur=${total}[a]`;
  return [...files.flatMap((f) => ["-i", f]), "-filter_complex", [...chains, mix].join(";"), "-map", "[a]", "-t", String(total), "-ar", "48000", output];
}

const CROSSFADE = 2;
/** Turn a track that was not made to loop into one that can: its end fades into its own beginning. */
export function loopArgs(track, output) {
  // The track is read twice: with one input and asplit, FFmpeg 6.1 writes an empty file, which then repeats forever in mixArgs.
  return ["-i", track, "-i", track, "-filter_complex",
    `[0]aresample=48000,atrim=start=${CROSSFADE},asetpts=PTS-STARTPTS[body];[1]aresample=48000,atrim=end=${CROSSFADE}[head];[body][head]acrossfade=d=${CROSSFADE}[a]`,
    "-map", "[a]", output];
}

/**
 * Music under the video's sound: set to a fixed level below the narration, ducked further while someone speaks, faded in
 * and out, and repeated for the whole video. The picture is copied.
 */
export function mixArgs({ video, music, gain, duration, hasAudio = true }, output) {
  const out = Math.max(0, duration - 3);
  const bed = `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${gain.toFixed(2)}dB,afade=t=in:d=2,afade=t=out:st=${out}:d=${duration - out}`;
  const graph = hasAudio
    ? `${bed}[m];[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit[v][key];[m][key]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=600[d];[v][d]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.83:level=false[a]`
    : `${bed}[a]`;
  // The repeated track is cut at the input, so that the graph never has an endless one.
  return ["-i", video, "-stream_loop", "-1", "-t", String(duration), "-i", music, "-filter_complex", graph, "-map", "0:v", "-map", "[a]", "-t", String(duration),
    "-c:v", "copy", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output];
}

/** The loop-ready file of a track and its loudness. Throws for a track that cannot be used, before anyone approves it. */
export function prepareMusic(music, { work, ffmpeg, probe, loudness }) {
  let track = music.path;
  if (!music.loop) {
    if (probe(track, false).duration < 3 * CROSSFADE) throw new Error(`music track "${music.id}" is too short to loop; it needs ${3 * CROSSFADE}s`);
    track = path.join(work, "loop.wav");
    ffmpeg(...loopArgs(music.path, track));
  }
  const level = loudness(track)?.input_i;
  if (!(level > -70)) throw new Error(`music track "${music.id}" is silent`);
  return { ...music, track, level };
}

/**
 * Turn a rendered video into the delivered one: swap in the narration, level the sound, lay the music under it. The
 * video part is { key, narration }, music comes from prepareMusic. step names a temporary file. Returns the result.
 */
export function finish(f, raw, { music, below, step, ffmpeg, probe, normalize }) {
  let video = raw;
  if (f.narration) {
    const dubbed = step("dub");
    ffmpeg("-i", raw, "-i", f.narration, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", dubbed);
    video = dubbed;
  }
  const leveled = step("level");
  if (normalize(f.key, video, leveled)) video = leveled;
  if (!music) return video;
  const mixed = step("mix");
  const { duration, hasAudio } = probe(video);
  ffmpeg(...mixArgs({ video, music: music.track, gain: -14 - below - music.level, duration, hasAudio }, mixed));
  console.log(`${f.key}: added "${music.title}", ${below} LU under the narration`);
  return mixed;
}
