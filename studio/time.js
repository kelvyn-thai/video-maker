// When things happen in a studio scene. The narration sets the pace: picture, captions and sound effects all read this
// file, so they cannot drift apart. Times are seconds from the start of the scene. Pure functions, no clock.
import { FPS } from "../src/timeline.js";

export const LEAD = 0.45; // before the first word, while the scene enters
export const GAP = 0.26; // between sentences
export const TAIL = 0.6; // after the last word, while the scene leaves
const KEYS_PER_SECOND = 32;

/** Text in one language. A plain string is the same in every language. */
export const inLanguage = (text, lang) => (text && typeof text === "object" ? text[lang] : text);
/** Narration marks important words with *stars*. They color the caption and are never spoken. */
export const withoutStars = (text) => text.replaceAll("*", "");

/** Share a sentence's time between its words by their length. */
function spread(text, start, end) {
  let strong = false;
  const words = text.trim().split(/\s+/).map((raw) => {
    if (raw.startsWith("*")) strong = true;
    const word = { text: withoutStars(raw), strong };
    if (raw.replace(/[^\p{L}\p{N}%*]+$/u, "").endsWith("*")) strong = false;
    return word;
  });
  const letters = words.reduce((n, w) => n + w.text.length + 1, 0);
  let at = start;
  return words.map((w) => {
    const from = at;
    at += ((end - start) * (w.text.length + 1)) / letters;
    return { ...w, startMs: Math.round(from * 1000), endMs: Math.round(at * 1000) };
  });
}

/** The timing of a scene from the measured length of each spoken sentence. An even number of frames, for previews at half the rate. */
export function sceneTime(scene, lang, durations) {
  let at = LEAD;
  const sentences = (scene.say?.[lang] ?? []).map((text, i) => {
    const start = at;
    const end = start + durations[i];
    at = end + GAP;
    return { text, start: +start.toFixed(3), end: +end.toFixed(3) };
  });
  const spoken = sentences.length ? sentences.at(-1).end : LEAD;
  const seconds = Math.max(spoken + TAIL + (scene.hold ?? 0), scene.seconds ?? 0, ...animationEnds(scene, lang, { sentences }).map((end) => end + TAIL));
  return { frames: Math.ceil((seconds * FPS) / 2) * 2, sentences, words: sentences.flatMap((s, i) => spread(s.text, s.start, s.end).map((w) => ({ ...w, sentence: i }))) };
}

/**
 * Captions of at most max letters. A sentence is never mixed with the next one, and a long one is shared out evenly,
 * preferably at a comma, so that no word is left alone on the last caption.
 */
export function captionsOf(words, max) {
  const length = (list) => list.reduce((n, w) => n + w.text.length + 1, -1);
  const pages = [];
  for (const sentence of new Set(words.map((w) => w.sentence))) {
    const own = words.filter((w) => w.sentence === sentence);
    // best[i] is the cheapest way to show the first i words. Breaking inside a phrase costs a little more than one more caption.
    const best = [{ cost: 0, from: 0 }];
    for (let i = 1; i <= own.length; i++) {
      for (let from = 0; from < i; from++) {
        const size = length(own.slice(from, i));
        if (size > max && i - from > 1) continue;
        const comma = i === own.length || /[,;:.!?]$/.test(own[i - 1].text);
        const cost = best[from].cost + 1 + ((max - size) / max) ** 2 * 0.9 + (comma ? 0 : 1.3);
        if (!best[i] || cost < best[i].cost) best[i] = { cost, from };
      }
    }
    const cut = [];
    for (let i = own.length; i > 0; i = best[i].from) cut.unshift(own.slice(best[i].from, i));
    pages.push(...cut);
  }
  // A caption stays until the next one, but not through a long pause.
  return pages.map((page, i) => ({ text: page.map((w) => w.text).join(" "), words: page, startMs: page[0].startMs, endMs: Math.min(pages[i + 1]?.[0].startMs ?? Infinity, page.at(-1).endMs + 350) }));
}

/** When item i appears: with the sentence it names (1 is the first), or one after another from the start. */
export function revealAt(item, i, time, step = 0.14) {
  const sentence = item?.on && time.sentences[item.on - 1];
  return sentence ? Math.max(0.1, sentence.start - 0.12) + (item.after ?? 0) : LEAD * 0.6 + i * step;
}

/** Terminal lines one after another: commands are typed, output appears. Returns one { start, end } per line. */
export function typing(window, lang, time, from) {
  let at = from + 0.35;
  return window.lines.map((line) => {
    const named = line.on && time.sentences[line.on - 1]?.start;
    const start = Math.max(at, named ?? 0);
    const end = start + (line.cmd ? Math.max(0.25, inLanguage(line.cmd, lang).length / KEYS_PER_SECOND) : 0.05);
    at = end + (line.cmd ? 0.3 : 0.08);
    return { start, end };
  });
}

/** When the movement of a scene is over, for scenes that could outlast their narration. */
function animationEnds(scene, lang, time) {
  const items = scene.items ?? scene.columns ?? scene.nodes ?? scene.lines ?? [];
  const ends = items.map((item, i) => revealAt(item, i, time) + (scene.kind === "stat" ? 1.7 : 0.9));
  for (const [i, w] of (scene.windows ?? []).entries()) ends.push(...typing(w, lang, time, revealAt(w, i, time)).map((l) => l.end));
  return ends;
}

/** Sound effects of a scene. Few on purpose: an effect marks something the viewer sees happen. */
export function cues(scene, lang, time, first) {
  const list = first ? [] : [{ at: 0, sound: "sweep" }];
  const each = (items, sound) => items?.forEach((item, i) => list.push({ at: revealAt(item, i, time), sound }));
  if (scene.kind === "stat") scene.items.forEach((item, i) => list.push({ at: revealAt(item, i, time) + 1.5, sound: i ? "pop" : "chime" }));
  if (scene.kind === "sort") each(scene.columns, "pop");
  if (["steps", "compare"].includes(scene.kind)) each(scene.items, "pop");
  if (scene.kind === "flow") each(scene.nodes, "tick");
  for (const [i, w] of (scene.windows ?? []).entries()) {
    typing(w, lang, time, revealAt(w, i, time)).forEach((l, n) => {
      if (w.lines[n].cmd) for (let at = l.start, k = 0; at < l.end; at += 2.2 / KEYS_PER_SECOND, k++) list.push({ at, sound: "key", turn: k });
    });
  }
  return list.filter((c) => c.at < time.frames / FPS).map((c) => ({ ...c, at: +c.at.toFixed(3) }));
}
