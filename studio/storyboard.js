// The storyboard: its shape and its rules. Nothing is spoken or drawn unless parseStoryboard accepts it.
import { z } from "zod";
import { PLATFORMS, STYLES } from "./styles.js";

export const LANGUAGES = ["en", "vi"];
const words = z.string().trim().min(1);
// One text for every language (a command, a file name), or one per language.
const text = z.union([words, z.strictObject({ en: words.optional(), vi: words.optional() }).refine((t) => t.en || t.vi, "needs a text")]);
const on = z.number().int().min(1).optional(); // appears with this sentence of the narration, 1 is the first
const tone = z.enum(["accent", "second", "good", "warn"]).optional();

const KINDS = {
  title: { kicker: text.optional(), lines: z.array(text).min(1).max(3), sub: text.optional(), links: z.array(words).max(4).optional() },
  stat: { title: text.optional(), items: z.array(z.strictObject({
    value: z.number(), from: z.number().optional(), max: z.number().positive().optional(), prefix: z.string().optional(), suffix: z.string().optional(),
    mark: z.number().optional(), markLabel: text.optional(), // a line on the ring, such as the pass mark
    label: text, as: z.enum(["ring", "timer", "number"]).default("number"), tone, on })).min(1).max(3) },
  terminals: { title: text.optional(), windows: z.array(z.strictObject({
    title: text, role: text.optional(), on, after: z.number().min(0).optional(), lines: z.array(z.strictObject({ cmd: text.optional(), out: text.optional(), strong: z.boolean().optional(), on })
      .refine((l) => Boolean(l.cmd) !== Boolean(l.out), "needs either cmd or out")).max(9) })).min(1).max(3) },
  sort: { title: text, columns: z.array(z.strictObject({ label: text, note: text.optional(), tone, cards: z.array(words).min(1).max(8), on })).min(2).max(3) },
  steps: { title: text, check: z.boolean().default(false), items: z.array(z.strictObject({ label: text, note: text.optional(), tag: text.optional(), tone, on })).min(2).max(7) },
  compare: { title: text, items: z.array(z.strictObject({ label: text, value: z.number().min(0), unit: text.optional(), note: text.optional(), tone, on })).min(2).max(5) },
  code: { title: text.optional(), file: words, lines: z.array(z.strictObject({ text: z.string(), mark: z.enum(["add", "del", "focus"]).optional(), on })).min(1).max(16) },
  flow: { title: text.optional(), nodes: z.array(z.strictObject({ id: words, label: text, icon: z.enum(["user", "balancer", "service", "pod", "node", "database", "code", "check", "box"]).default("box"), col: z.number().int().min(0).max(4), row: z.number().int().min(0).max(3), tone, on })).min(2).max(9),
    edges: z.array(z.strictObject({ from: words, to: words, on })).min(1).max(12), group: text.optional() },
  repo: { title: text.optional(), name: words, about: text, files: z.array(words).max(6).default([]), url: words, items: z.array(z.strictObject({ label: text, on })).max(4).default([]) },
  footage: { video: words, format: z.enum(["landscape", "portrait"]).default("landscape"), start: z.number().min(0), end: z.number().positive(), title: text.optional(), zoom: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), scale: z.number().min(1).max(4) }).optional() },
};
const sentences = z.array(words.max(260)).min(1).max(12);
const common = {
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and -"),
  say: z.strictObject({ en: sentences.optional(), vi: sentences.optional() }).optional(),
  from: z.array(words).min(1).optional(), // ids in sources that support what this scene says and shows
  hold: z.number().min(0).max(6).optional(), // extra seconds after the last word
  seconds: z.number().min(1).max(20).optional(), // the least length, for scenes without narration
};
const voice = z.strictObject({
  provider: z.enum(["magpie", "say", "piper", "azure", "recorded"]),
  voice: z.string().regex(/^[\p{L}\p{N} _()-]+$/u, "is the name of a preset voice or of your own recordings, never a path"),
  speed: z.number().min(0.8).max(1.3).default(1),
});

export const storyboardShape = z.strictObject({
  version: z.literal(1),
  style: z.enum(Object.keys(STYLES)),
  title: text,
  label: text.optional(), // the small series name in the corner
  voices: z.strictObject({ en: voice.optional(), vi: voice.optional() }).default({}),
  music: z.strictObject({ track: words, below: z.number().min(10).max(30).default(18) }).nullish(),
  sfx: z.boolean().default(true),
  // Where the facts come from: a public link, or a part of a recording such as "career-ckad.mp4 61-85".
  sources: z.array(z.strictObject({ id: words, where: z.string().regex(/^(https:\/\/\S+|[^/\\]+\.\w+ \d+(\.\d+)?-\d+(\.\d+)?)$/, 'is a https link, or "recording.mp4 start-end"') })).default([]),
  scenes: z.array(z.discriminatedUnion("kind", Object.entries(KINDS).map(([kind, shape]) => z.strictObject({ kind: z.literal(kind), ...common, ...shape })))).min(1).max(40),
});

// shortcut: known key formats and personal patterns only; names of people and companies come from private-terms.txt.
const PRIVATE = [
  ["a credential", /AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20}|github_pat_\w{20}|glpat-[\w-]{10}|sk-[A-Za-z0-9_-]{20}|xox[abprs]-[\w-]{10}|npm_[A-Za-z0-9]{20}|AIza[\w-]{30}|eyJ[\w-]{15,}\.[\w-]{15,}|-----BEGIN [A-Z ]*PRIVATE KEY/],
  ["an email address", /[\w.+-]+@[\w-]+\.[a-z]{2,}/i],
  ["a home folder", /\/(Users|home)\/[\w.-]+|C:\\Users\\/i],
  ["a private network address", /\b(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+\b/],
];
/** What is private in a text, without repeating it. */
export function privateIn(value, terms = []) {
  const found = PRIVATE.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
  return terms.some((t) => value.toLowerCase().includes(t.toLowerCase())) ? [...found, "a term from private-terms.txt"] : found;
}

const strings = (value, path = []) => (typeof value === "string" ? [[path, value]]
  : value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => strings(v, [...path, k])) : []);
const where = (path) => path.reduce((s, p) => (/^\d+$/.test(p) ? `${s}[${p}]` : s ? `${s}.${p}` : String(p)), "");

/** Validate a storyboard for the wanted languages. Throws one error that lists every problem. */
export function parseStoryboard(value, { languages = LANGUAGES, privateTerms = [] } = {}) {
  const fail = (problems) => { throw new Error(`the storyboard is not valid:\n${problems.map((p) => `  - ${p}`).join("\n")}`); };
  // Scene ids make the messages readable, so they are added to the path where they are known.
  const at = (path) => (path[0] === "scenes" && value?.scenes?.[path[1]]?.id ? `${where(path.slice(0, 2))} "${value.scenes[path[1]].id}" ${where(path.slice(2))}`.trim() : where(path) || "storyboard");
  const result = storyboardShape.safeParse(value);
  const problems = result.success ? [] : result.error.issues.map((i) => `${at(i.path)}: ${i.message}`);
  for (const [path, s] of strings(value)) for (const what of privateIn(s, privateTerms)) problems.push(`${at(path)}: contains ${what}`);
  if (!result.success) fail(problems);

  const board = result.data;
  const ids = new Set();
  const sources = new Set(board.sources.map((s) => s.id));
  board.scenes.forEach((scene, i) => {
    const name = at(["scenes", i]);
    if (ids.has(scene.id)) problems.push(`${name}: this id is used twice`);
    ids.add(scene.id);
    const counts = languages.map((l) => scene.say?.[l]?.length ?? 0);
    if (scene.say && new Set(counts).size > 1) problems.push(`${name}: has ${languages.map((l, n) => `${counts[n]} ${l}`).join(" and ")} sentences; every language needs the same number`);
    for (const [n, l] of languages.entries()) if (scene.say && !counts[n]) problems.push(`${name}: has no ${l} narration`);
    if (!scene.say && !scene.seconds) problems.push(`${name}: without narration it needs "seconds"`);
    if (scene.say && !scene.from) problems.push(`${name}: says something, so it needs "from" with the ids of its sources`);
    for (const id of scene.from ?? []) if (!sources.has(id)) problems.push(`${name}: source "${id}" is not listed in sources`);
    for (const [path, t] of texts(scene)) for (const l of languages) if (!t[l]) problems.push(`${name} ${path}: has no ${l} text`);
    const spoken = Math.max(...counts);
    const shown = [...(scene.items ?? []), ...(scene.columns ?? []), ...(scene.nodes ?? []), ...(scene.edges ?? []), ...(scene.lines ?? []), ...(scene.windows ?? []).flatMap((w) => [w, ...w.lines])];
    for (const item of shown) if (item?.on > spoken) problems.push(`${name}: something appears with sentence ${item.on}, but there are only ${spoken}`);
    if (scene.kind === "flow") {
      const nodes = new Set(scene.nodes.map((n) => n.id));
      if (nodes.size < scene.nodes.length) problems.push(`${name}: two nodes have the same id`);
      for (const e of scene.edges) for (const id of [e.from, e.to]) if (!nodes.has(id)) problems.push(`${name}: edge names "${id}", which is not a node`);
    }
    if (scene.kind === "footage" && scene.end <= scene.start) problems.push(`${name}: must end after it starts`);
  });
  for (const l of languages) if (board.scenes.some((s) => s.say) && !board.voices[l]) problems.push(`voices.${l}: choose a voice`);
  if (problems.length) fail(problems);
  return board;
}

/** Every text of a scene that is given per language, except the narration. */
function texts(value, path = "") {
  if (!value || typeof value !== "object") return [];
  if (!Array.isArray(value) && ("en" in value || "vi" in value)) return [[path, value]];
  return Object.entries(value).filter(([k]) => k !== "say").flatMap(([k, v]) => texts(v, Array.isArray(value) ? `${path}[${k}]` : path ? `${path}.${k}` : k));
}

export const platformNames = Object.keys(PLATFORMS);
