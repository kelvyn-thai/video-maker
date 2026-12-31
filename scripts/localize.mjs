// The language versions of a finished edit: one script per language that holds the voice and the translated text.
// Times are seconds in the finished video, so the cuts, zooms and highlights of the edit stay as they are.
import { z } from "zod";
import { captionPages, remapCaptions, totalFrames, FPS } from "../src/timeline.js";
import { voiceShape } from "./audio.mjs";

export const LANGUAGE_NAMES = { en: "English", vi: "Vietnamese" };
const SENTENCE_CHARS = 160; // long enough that a sentence is translated whole

/** Sentences of one video, in output time, with an empty translation. */
const sentences = (captions, keeps) => captionPages(remapCaptions(captions, keeps), SENTENCE_CHARS)
  .map((p) => ({ start: p.startMs / 1000, end: Math.min(p.endMs / 1000, +(totalFrames(keeps) / FPS).toFixed(3)), source: p.text }));

/** A new script. Text in the recording's own language is filled in; a translation is left empty to be written. */
export function scriptSkeleton({ plan, captions, language, sourceLanguage, voice }) {
  const same = language === sourceLanguage;
  const part = (f) => f && {
    steps: f.steps.map((s) => ({ source: s.title, text: same ? s.title : "" })),
    segments: sentences(f.captions ?? captions, f.keeps).map((s) => ({ ...s, text: same ? s.source : "" })),
  };
  return { language, voice, landscape: part(plan.landscape), portrait: part(plan.portrait) ?? null };
}

const partShape = z.strictObject({
  steps: z.array(z.strictObject({ source: z.string(), text: z.string().trim().min(1, "not translated yet").max(40) })),
  segments: z.array(z.strictObject({ start: z.number(), end: z.number(), source: z.string(), text: z.string().trim().min(1, "not translated yet") })),
});
const scriptShape = z.strictObject({ language: z.enum(["en", "vi"]), voice: voiceShape, landscape: partShape, portrait: partShape.nullable() });

/** Validate a script against the edit it translates. Throws one error that lists every problem. */
export function parseScript(value, { plan, captions, language }) {
  const result = scriptShape.safeParse(value);
  const problems = result.success ? [] : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  if (result.success) {
    const script = result.data;
    if (script.language !== language) problems.push(`language: is ${script.language}, not ${language}`);
    for (const id of ["landscape", "portrait"]) {
      const f = plan[id];
      if (!f !== !script[id]) problems.push(`${id}: the edit ${f ? "has" : "has no"} this video`);
      if (!f || !script[id]) continue;
      if (JSON.stringify(script[id].steps.map((s) => s.source)) !== JSON.stringify(f.steps.map((s) => s.title))) {
        problems.push(`${id}.steps: the edit has other step titles now. Run localize again with --replace`);
      }
      const spoken = (list) => JSON.stringify(list.map((s) => [s.start, s.end, s.source]));
      if (spoken(script[id].segments) !== spoken(sentences(f.captions ?? captions, f.keeps))) {
        problems.push(`${id}.segments: the cuts or the transcript changed since this script was made. Run localize again with --replace`);
      }
    }
  }
  if (problems.length) throw new Error(`the ${LANGUAGE_NAMES[language]} script is not ready:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return result.data;
}

/** Words for on-screen captions, sharing a segment's time by their length. */
export function spreadWords(segments) {
  return segments.flatMap(({ start, end, text }) => {
    const list = text.trim().split(/\s+/);
    const letters = list.reduce((n, w) => n + w.length, 0);
    let at = start * 1000;
    return list.map((word) => {
      const startMs = Math.round(at);
      at += ((end - start) * 1000 * word.length) / letters;
      return { text: word, startMs, endMs: Math.round(at), timestampMs: null, confidence: null };
    });
  });
}

// Commands, flags, paths, file names, identifiers and acronyms.
const TECHNICAL = /--?[a-z][\w-]*|[\w$]+(?:[._/:=-][\w$]+)+|\b[A-Z]{2,}[0-9]*\b|\b\d+(?:\.\d+)+\b/g;
/** Terms of the source that a translation dropped or changed. A warning for a person, not a rule. */
export function lostTerms(segments, names) {
  return segments.flatMap(({ source, text }, i) => {
    const wanted = [...new Set([...(source.match(TECHNICAL) ?? []), ...names.filter((n) => source.toLowerCase().includes(n.toLowerCase()))])];
    const lost = wanted.filter((t) => !text.toLowerCase().includes(t.toLowerCase()));
    return lost.length ? [`segment ${i + 1}: "${lost.join("\", \"")}" is not in the translation`] : [];
  });
}
