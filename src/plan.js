// The edit plan: its shape, its rules, and a readable summary. Nothing renders unless parsePlan accepts it.
import { z } from "zod";
import { PROFILES } from "./profiles.js";
import { FPS, intersectRanges, toFrames, totalFrames } from "./timeline.js";

const seconds = z.number().min(0);
const part = z.number().min(0).max(1);
const words = z.string().trim().min(1);
const area = { start: seconds, end: seconds, x: part, y: part, width: part, height: part };

const captions = z.array(z.object({
  text: z.string(), startMs: seconds, endMs: seconds, timestampMs: z.number().nullable(), confidence: z.number().nullable(),
}));
const format = {
  keeps: z.array(z.tuple([seconds, seconds])).min(1, "nothing to keep: the timeline is empty"),
  zooms: z.array(z.strictObject({ start: seconds, end: seconds, x: part, y: part, scale: z.number().min(1).max(4) })),
  highlights: z.array(z.strictObject(area)).default([]),
  steps: z.array(z.strictObject({ start: seconds, end: seconds, title: words.max(40) })).default([]),
  captions: captions.optional(), // replaces the shared transcript in this format only
};
const schema = z.strictObject({
  version: z.literal(2, "this plan was made by an older version; run propose again with --replace"),
  profile: z.enum(Object.keys(PROFILES)).default("ai-tools"),
  source: z.strictObject({ file: words, sha256: z.string().regex(/^[0-9a-f]{64}$/), width: z.number().int().positive(), height: z.number().int().positive(), duration: z.number().positive() }),
  // Background music for both videos. Left out or null means none. "below" is how far under the narration it sits.
  music: z.strictObject({ track: words, below: z.number().min(10).max(30).default(16) }).nullish(),
  privacy: z.strictObject({
    reviewed: z.boolean(),
    findings: z.array(z.strictObject({
      start: seconds, end: seconds, where: z.enum(["screen", "audio"]), note: words,
      resolution: z.enum(["open", "redacted", "cut", "accepted"]), reason: words.optional(),
    })),
    redactions: z.array(z.strictObject({ ...area, mode: z.enum(["box", "blur"]) })),
  }),
  landscape: z.strictObject(format),
  portrait: z.strictObject({ topic: words, allowAnyLength: z.boolean().optional(), focus: z.array(z.strictObject(area)), ...format }).nullable(),
});

const where = (path) => path.reduce((s, p) => (typeof p === "number" ? `${s}[${p}]` : s ? `${s}.${p}` : String(p)), "");
const fail = (problems) => { throw new Error(`the edit plan is not valid:\n${problems.map((p) => `  - ${p}`).join("\n")}`); };
function read(shape, value, prefix = []) {
  const result = shape.safeParse(value);
  if (!result.success) fail(result.error.issues.map((i) => `${where([...prefix, ...i.path]) || "plan"}: ${i.message}`));
  return result.data;
}

/** Validate a plan and its transcript against the real working copy. Throws one error that lists every problem. */
export function parsePlan(value, transcript, actual) {
  if (value?.version !== 2) read(schema.pick({ version: true }).loose(), value ?? {}); // one clear message for old plans
  const plan = read(schema, value);
  const shared = read(captions, transcript, ["captions.json"]);
  const problems = [];
  const limit = actual.duration + 1 / FPS;
  const ranges = (list, path, overlapAllowed = false) => list.forEach(([start, end], i) => {
    const at = `${path}[${i}]`;
    if (toFrames(end) <= toFrames(start)) problems.push(`${at}: must end at least one frame after it starts`);
    if (toFrames(end) > toFrames(actual.duration)) problems.push(`${at}: ends at ${end}s but the recording is ${actual.duration.toFixed(2)}s long`);
    if (!overlapAllowed && i && start < list[i - 1][1]) problems.push(`${at}: overlaps or comes before the previous one`);
  });
  const timed = (list) => list.map((r) => [r.start, r.end]);
  const regions = (list, path, min) => list.forEach((r, i) => {
    if (r.width < min || r.height < min) problems.push(`${path}[${i}]: width and height must be at least ${min}`);
    if (r.x + r.width > 1.000001 || r.y + r.height > 1.000001) problems.push(`${path}[${i}]: reaches outside the picture`);
  });
  const spoken = (list, path) => list.forEach((c, i) => {
    if (c.endMs < c.startMs) problems.push(`${path}[${i}]: ends before it starts`);
    if (c.endMs > limit * 1000) problems.push(`${path}[${i}]: ends after the recording`);
    if (i && c.startMs < list[i - 1].startMs) problems.push(`${path}[${i}]: starts before the previous word`);
  });

  for (const key of /** @type {const} */ (["width", "height"])) {
    if (plan.source[key] !== actual[key]) problems.push(`source.${key}: is ${plan.source[key]} but the working copy has ${actual[key]}`);
  }
  if (Math.abs(plan.source.duration - actual.duration) > 1 / FPS) problems.push(`source.duration: is ${plan.source.duration} but the working copy is ${actual.duration}s long`);
  spoken(shared, "captions.json");
  const formats = Object.entries({ landscape: plan.landscape, portrait: plan.portrait }).flatMap(([id, f]) => (f ? [{ id, ...f }] : []));
  for (const f of formats) {
    ranges(f.keeps, `${f.id}.keeps`);
    ranges(timed(f.zooms), `${f.id}.zooms`);
    ranges(timed(f.highlights), `${f.id}.highlights`);
    regions(f.highlights, `${f.id}.highlights`, 0.005);
    ranges(timed(f.steps), `${f.id}.steps`);
    if (f.captions) spoken(f.captions, `${f.id}.captions`);
  }
  if (plan.portrait) {
    ranges(timed(plan.portrait.focus), "portrait.focus");
    regions(plan.portrait.focus, "portrait.focus", 0.1);
    for (const [at] of intersectRanges(timed(plan.portrait.zooms), timed(plan.portrait.focus))) {
      problems.push(`portrait.zooms: a zoom runs during a focus area at ${at}s and would hide it; use one or the other`);
    }
    plan.portrait.highlights.forEach((h, i) => {
      const inside = (f) => h.x >= f.x - 0.001 && h.y >= f.y - 0.001 && h.x + h.width <= f.x + f.width + 0.001 && h.y + h.height <= f.y + f.height + 0.001;
      if (plan.portrait.focus.some((f) => h.start < f.end && f.start < h.end && !inside(f))) problems.push(`portrait.highlights[${i}]: is partly outside the focus area shown at that time`);
    });
    const length = totalFrames(plan.portrait.keeps) / FPS;
    if (!plan.portrait.allowAnyLength && (length < 30 || length > 60)) {
      problems.push(`portrait.keeps: the short is ${length.toFixed(1)}s, not 30 to 60s; change the keeps or set "allowAnyLength": true`);
    }
  }
  const { findings, redactions } = plan.privacy;
  ranges(timed(redactions), "privacy.redactions", true);
  regions(redactions, "privacy.redactions", 0.001);
  ranges(timed(findings), "privacy.findings", true);
  findings.forEach((f, i) => {
    const at = `privacy.findings[${i}]`;
    // In whole frames, because a cut is rounded to the nearest one.
    const hidden = [Math.floor(f.start * FPS), Math.ceil(f.end * FPS)];
    const kept = formats.flatMap((x) => intersectRanges([hidden], x.keeps.map((k) => k.map(toFrames)))).map((k) => k.map((n) => +(n / FPS).toFixed(2)));
    if (f.resolution === "cut" && kept.length) problems.push(`${at}: marked as cut, but ${kept[0][0]}s to ${kept[0][1]}s is still in a video`);
    if (f.resolution === "accepted" && !f.reason) problems.push(`${at}: accepting it needs a written "reason"`);
    if (f.resolution === "redacted" && f.where === "audio") problems.push(`${at}: a redaction hides only the picture; cut speech instead`);
    else if (f.resolution === "redacted" && !redactions.some((r) => r.start <= f.start && r.end >= f.end)) {
      problems.push(`${at}: marked as redacted, but no redaction covers ${f.start}s to ${f.end}s`);
    }
  });
  if (problems.length) fail(problems);
  return { plan, captions: shared };
}

/** Reasons why the privacy review still blocks approval. */
export function openPrivacyIssues({ privacy }) {
  return [
    ...(privacy.reviewed ? [] : ['privacy.reviewed is false: look through every privacy sheet and the transcript, then set it to true']),
    ...privacy.findings.flatMap((f, i) => (f.resolution === "open" ? [`privacy.findings[${i}] is open: ${f.note}`] : [])),
  ];
}

/** What a person needs to read before approving. */
export function describePlan(name, plan) {
  const span = (a, b) => `${a}s to ${b}s`;
  const list = (items, none) => (items.length ? items.map((s) => `- ${s}`).join("\n") : none);
  const section = (title, f) => {
    const length = f.keeps.reduce((n, [a, b]) => n + b - a, 0);
    const cuts = [];
    let at = 0;
    for (const [a, b] of [...f.keeps, [plan.source.duration, plan.source.duration]]) {
      if (a - at > 0.001) cuts.push(span(at, a));
      at = b;
    }
    return `## ${title}: ${length.toFixed(1)}s\n\n### Keep\n${list(f.keeps.map(([a, b]) => span(a, b)), "Nothing.")}\n\n### Cut\n${list(cuts, "Nothing.")}\n\n`
      + (f.focus ? `### Focus areas\n${list(f.focus.map((r) => `${span(r.start, r.end)}: from x ${r.x}, y ${r.y}, size ${r.width} by ${r.height}`), "None: the whole screen is shown small.")}\n\n` : "")
      + `### Zooms\n${list(f.zooms.map((z) => `${span(z.start, z.end)}: ${z.scale}x at x ${z.x}, y ${z.y}`), "None.")}\n\n`
      + `### Highlight boxes\n${list(f.highlights.map((r) => `${span(r.start, r.end)}: from x ${r.x}, y ${r.y}, size ${r.width} by ${r.height}`), "None.")}\n\n`
      + `### Step headers\n${list(f.steps.map((s, i) => `${span(s.start, s.end)}: ${i + 1} of ${f.steps.length}, ${s.title}`), "None.")}\n`;
  };
  const { privacy: p, source: s } = plan;
  return `# ${name}: proposed edit (approve before rendering)\n\nSource ${s.file}, ${s.duration.toFixed(1)}s, ${s.width}x${s.height}. Profile: ${plan.profile}.\n\n`
    + `${section("Landscape", plan.landscape)}\n`
    + (plan.portrait ? section(`Portrait short, "${plan.portrait.topic}"`, plan.portrait) : "## Portrait short\n\nNot planned.\n")
    + `\n## Background music\n\n${plan.music ? `${plan.music.track}, ${plan.music.below} LU under the narration, lower again while speaking` : "None."}\n`
    + `\n## Privacy\n\nReviewed: ${p.reviewed ? "yes" : "no"}\n\n### Findings\n${list(p.findings.map((f) => `${span(f.start, f.end)}, ${f.where}: ${f.note} (${f.resolution}${f.reason ? `: ${f.reason}` : ""})`), "None recorded.")}\n\n`
    + `### Hidden areas, in both videos\n${list(p.redactions.map((r) => `${span(r.start, r.end)}: ${r.mode}, from x ${r.x}, y ${r.y}, size ${r.width} by ${r.height}`), "None.")}\n`;
}
