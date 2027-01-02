// Narration for the studio: voice providers, a cache of spoken sentences, and a check that listens to every take.
// Only preset voices. Nothing here accepts a recording of a person, and a paid provider runs only with its own key.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { MAGPIE, MAGPIE_LANGUAGES, MAGPIE_VOICES, speak } from "./audio.mjs";
import { ffmpeg, loudness, probe, run } from "./ffmpeg.mjs";
import { fresh, readJson, save, sha256, sha256File } from "./media.mjs";
import { mismatch, readDictionary, spokenText } from "./spoken.mjs";

const MODEL = process.env.WHISPER_MODEL ?? path.join(os.homedir(), ".cache/whisper.cpp/ggml-large-v3-turbo.bin");
const AZURE_PRICE = 15; // US dollars per million characters, neural voices, read on 2027-01-01; check the current page

export const PROVIDERS = {
  magpie: { paid: false, license: "NVIDIA Open Model License: commercial use allowed, NVIDIA claims no rights to the sound. Preset voices made with consent, by NVIDIA's own statement", missing: () => !fs.existsSync(MAGPIE) && `${MAGPIE} is missing, see docs/studio.md` },
  say: { paid: false, license: "macOS license: personal, non-commercial use only", missing: () => process.platform !== "darwin" && "needs macOS" },
  piper: { paid: false, license: "Piper is GPL-3.0, and every voice has its own license in its MODEL_CARD", missing: () => null },
  recorded: { paid: false, license: "your own voice, or one you are allowed to use", missing: () => null },
  azure: { paid: true, license: "Microsoft Azure Speech terms. Paid after the free monthly amount", missing: () => (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION ? null : "set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION, or use the free provider magpie") },
};

/** Characters and price of a narration, before anything is called. Free providers cost 0. */
export function estimateCost(provider, sentences) {
  const characters = sentences.reduce((n, s) => n + s.length, 0);
  return { characters, dollars: PROVIDERS[provider].paid ? +((characters / 1e6) * AZURE_PRICE).toFixed(4) : 0 };
}

const xml = (s) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function azure({ voice }, lang, text, output) {
  const response = await fetch(`https://${process.env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": process.env.AZURE_SPEECH_KEY, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "riff-48khz-16bit-mono-pcm", "User-Agent": "video-maker" },
    body: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${MAGPIE_LANGUAGES[lang]}"><voice name="${xml(voice)}">${xml(text)}</voice></speak>`,
  });
  if (!response.ok) throw new Error(`Azure Speech refused the request: ${response.status} ${response.statusText}`);
  fs.writeFileSync(output, Buffer.from(await response.arrayBuffer()));
}

/** Magpie's own server, so that the model is loaded once for all sentences. Listens on this computer only. */
async function startMagpie() {
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer().once("error", reject).listen(0, "127.0.0.1", () => { const { port: free } = probe.address(); probe.close(() => resolve(free)); });
  });
  const model = "nvidia/magpie_tts_multilingual_357m";
  const server = spawn(MAGPIE, ["serve", "--port", String(port), "--no-ui", "--tts-model", model, "--tokenizer-dir", model, "--codec-model", "nvidia/nemo-nano-codec-22khz-1.89kbps-21.5fps"], { stdio: "ignore" });
  const stop = () => server.kill();
  process.once("exit", stop);
  for (let i = 0; i < 240; i++) {
    if (server.exitCode !== null) throw new Error("the Magpie voice did not start. Run: npm run doctor");
    if (await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false)) {
      return {
        stop: () => { process.off("exit", stop); stop(); },
        async speak(text, voice, lang, output) {
          const response = await fetch(`http://127.0.0.1:${port}/v1/audio/speech`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: text, voice: String(MAGPIE_VOICES[voice]), language: MAGPIE_LANGUAGES[lang], response_format: "wav" }) });
          if (!response.ok) throw new Error(`the Magpie voice failed: ${(await response.text()).slice(0, 200)}`);
          fs.writeFileSync(output, Buffer.from(await response.arrayBuffer()));
        },
      };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  stop();
  throw new Error("the Magpie voice did not answer within a minute");
}

/** What whisper hears in each file. */
export function listen(files, lang, work) {
  if (!files.length) return [];
  const heard = files.map((file, i) => { const wav = path.join(work, `heard-${i}.wav`); ffmpeg("-i", file, "-ar", "16000", "-ac", "1", fresh(wav)); return wav; });
  const terms = fs.readFileSync(path.resolve(import.meta.dirname, "../languages", lang === "vi" ? "vi.txt" : "eng.txt"), "utf8").trim();
  run("whisper-cli", ["-m", MODEL, "-l", lang, "-mc", "0", "-nt", "-np", "-otxt", "--prompt", terms, ...heard]);
  return heard.map((f) => fs.readFileSync(`${f}.txt`, "utf8").replace(/\s+/g, " ").trim());
}

/** A take without the silence around it, at 48 kHz and at the same level as every other sentence. */
function tidy(raw, output, work) {
  const trimmed = path.join(work, "trimmed.wav");
  const edge = "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04";
  ffmpeg("-i", raw, "-af", `${edge},areverse,${edge},areverse,afade=t=in:d=0.008`, "-ar", "48000", "-ac", "1", fresh(trimmed));
  const level = loudness(trimmed)?.input_i;
  ffmpeg("-i", trimmed, "-af", `volume=${level > -70 ? Math.max(-20, Math.min(20, -18 - level)).toFixed(2) : 0}dB,alimiter=limit=0.9:level=false`, fresh(output));
  return probe(output, false).duration;
}

export const TRIES = 3;
export const LIMIT = 0.2; // share of letters that may differ before a sentence is spoken again

/**
 * Speak sentences, or take them from the cache. Every new take is transcribed and compared; a bad one is made again with
 * another seed, and the best is kept. Returns { file, duration, heard, off, tries } per sentence, in order.
 * engine and ears can be replaced in tests.
 */
export async function speakAll({ voice, lang, sentences, cache, work, recordings, dictionary = readDictionary(lang), log = console.log, engine, ears = (files) => listen(files, lang, work) }) {
  fs.mkdirSync(cache, { recursive: true });
  const { provider } = voice;
  const sources = provider === "recorded" ? sentences.map((_, i) => path.join(recordings, `${voice.voice}.${lang}-${String(i + 1).padStart(3, "0")}.wav`)) : [];
  const unread = sources.flatMap((f, i) => (fs.existsSync(f) ? [] : [`  ${path.basename(f)}  ${sentences[i].replaceAll("*", "")}`]));
  if (unread.length) throw new Error(`record these sentences, one file each, in ${recordings}:\n${unread.join("\n")}`);
  const jobs = sentences.map((written, i) => {
    const text = spokenText(written, lang, dictionary);
    const source = sources[i] && { path: sources[i], sha256: sha256File(sources[i]) };
    const file = path.join(cache, `voice-${sha256(JSON.stringify([2, provider, voice.voice, lang, text, source?.sha256])).slice(0, 32)}.wav`);
    return { text, file, note: `${file}.json`, source: source?.path };
  });
  const missing = [...new Map(jobs.filter((j) => !fs.existsSync(j.file) || !fs.existsSync(j.note)).map((j) => [j.file, j])).values()];
  if (missing.length) {
    const why = !engine && PROVIDERS[provider].missing();
    if (why) throw new Error(`the ${provider} voice cannot be used: ${why}`);
    if (PROVIDERS[provider].paid) { const cost = estimateCost(provider, missing.map((j) => j.text)); log(`${provider}: ${cost.characters} characters, about $${cost.dollars} at most`); }
    const magpie = !engine && provider === "magpie" ? await startMagpie() : null;
    const say = engine ?? (async (text, output, attempt, source) => {
      if (source) return ffmpeg("-i", source, "-ac", "1", output);
      if (magpie && attempt === 1) return magpie.speak(text, voice.voice, lang, output);
      if (provider === "azure") return azure(voice, lang, text, output);
      return speak({ ...voice, lang, seed: attempt }, text, output, { ffmpeg, work });
    });
    try {
      let open = missing.map((j) => ({ ...j, best: null }));
      // A voice without randomness gives the same take again, so it gets one try.
      for (let attempt = 1; open.length && attempt <= (engine || provider === "magpie" ? TRIES : 1); attempt++) {
        log(`${lang}: speaking ${open.length} sentence${open.length > 1 ? "s" : ""}${attempt > 1 ? ` again, try ${attempt}` : ""}`);
        for (const [i, j] of open.entries()) { j.take = fresh(path.join(work, `take-${attempt}-${i}.wav`)); await say(j.text, j.take, attempt, j.source); }
        const heard = ears(open.map((j) => j.take));
        open = open.filter((j, i) => {
          const off = +mismatch(j.text, heard[i], lang, dictionary).toFixed(3);
          if (!j.best || off < j.best.off) j.best = { take: j.take, heard: heard[i], off };
          if (off > LIMIT && attempt < (engine || provider === "magpie" ? TRIES : 1)) return true;
          const partial = `${j.file}.${process.pid}.partial.wav`; // another storyboard may speak the same sentence now
          const duration = tidy(j.best.take, partial, work);
          save(j.note, { text: j.text, heard: j.best.heard, off: j.best.off, tries: attempt, duration });
          fs.renameSync(partial, j.file); // last: the sound file means the sentence is finished
          return false;
        });
      }
    } finally { magpie?.stop(); }
  }
  return jobs.map(({ file, note }) => ({ file, ...readJson(note) }));
}
