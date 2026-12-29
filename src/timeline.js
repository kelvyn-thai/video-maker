// Pure timeline math, shared by the render and the CLI. Times are seconds in the source unless noted.
export const FPS = 30;
export const FORMATS = { landscape: { width: 1920, height: 1080 }, portrait: { width: 1080, height: 1920 } };
// Portrait pixels that TikTok and Shorts can cover with their own text and buttons. There is no official figure for
// normal posts, so these are the larger published ad values.
export const SAFE = { top: 288, bottom: 672, left: 48, right: 192 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (k) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };

export const toFrames = (seconds) => Math.round(seconds * FPS);
export const clipFrames = ([a, b]) => Math.max(1, toFrames(b - a));
export const totalFrames = (keeps) => keeps.reduce((n, k) => n + clipFrames(k), 0);

/** Parts of a that are also in b, at least min seconds long. */
export function intersectRanges(a, b, min = 0) {
  return a.flatMap(([s, e]) => b.map(([s2, e2]) => [Math.max(s, s2), Math.min(e, e2)])).filter(([s, e]) => e > s && e - s >= min);
}

/** Turn the silences to cut into the parts to keep. */
export function keepsFromSilences(silences, duration, pad = 0.25) {
  const keeps = [];
  let at = 0;
  for (const [s, e] of silences) {
    const cutFrom = s <= 0 ? 0 : s + pad;
    const cutTo = e >= duration ? duration : e - pad;
    if (cutTo <= cutFrom) continue;
    if (cutFrom > at) keeps.push([at, cutFrom]);
    at = cutTo;
  }
  if (duration > at) keeps.push([at, duration]);
  return keeps.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]);
}

/** Move captions from source time to output time, dropping words that were cut. */
export function remapCaptions(captions, keeps) {
  const out = [];
  let offset = 0;
  for (const [a, b] of keeps) {
    for (const c of captions) {
      const mid = (c.startMs + c.endMs) / 2000;
      if (mid < a || mid >= b) continue;
      const move = (ms) => Math.round((offset + clamp(ms / 1000, a, b) - a) * 1000);
      out.push({ ...c, startMs: move(c.startMs), endMs: move(c.endMs), timestampMs: null });
    }
    offset += b - a;
  }
  return out;
}

/** Output frame that shows the middle of a source range, or null when the range is cut. */
export function outputFrame([start, end], keeps) {
  let offset = 0;
  for (const k of keeps) {
    const [shown] = intersectRanges([[start, end]], [k]);
    if (shown) return offset + Math.min(clipFrames(k) - 1, toFrames((shown[0] + shown[1]) / 2 - k[0]));
    offset += clipFrames(k);
  }
  return null;
}

/** The whole source fitted between the view's side margins, enlarged by zoom around x, y, never leaving an avoidable gap. */
function zoomBox(source, view, { x, y, scale }) {
  const lo = view.left ?? 0;
  const room = view.width - (view.right ?? 0) - lo;
  const size = Math.min(room / source.width, view.height / source.height) * scale;
  const width = source.width * size;
  const height = source.height * size;
  const place = (length, room, f) => (length <= room ? (room - length) / 2 : clamp(room / 2 - f * length, room - length, 0));
  return { width, height, left: lo + place(width, room, x), top: place(height, view.height, y) };
}

/** The source placed so that the whole region is visible inside the view's side margins. */
function focusBox(source, view, region) {
  const lo = view.left ?? 0;
  const hi = view.width - (view.right ?? 0);
  const size = Math.min((hi - lo) / (region.width * source.width), view.height / (region.height * source.height));
  const width = source.width * size;
  const height = source.height * size;
  const place = (length, room, from, span, min, max) => {
    const centred = (min + max) / 2 - (from + span / 2) * length;
    const covering = length <= room ? (room - length) / 2 : clamp(centred, room - length, 0);
    return clamp(covering, min - from * length, max - (from + span) * length);
  };
  return {
    width, height,
    left: place(width, view.width, region.x, region.width, lo, hi),
    top: place(height, view.height, region.y, region.height, 0, view.height),
  };
}

const blend = (a, b, k) => Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + (b[key] - a[key]) * k]));

/** Position of the source picture inside the view at source time t, for a clip that starts at clipStart. */
export function frameAt({ t, clipStart = 0, zooms, focus, source, view, ramp = 0.6 }) {
  const whole = zoomBox(source, view, { x: 0.5, y: 0.5, scale: 1 });
  const place = (region) => (region ? focusBox(source, view, region) : whole);
  const current = focus.find((f) => t >= f.start && t < f.end);
  const previous = focus.findLast((f) => f.end <= t && (!current || f.end >= current.start));
  const since = current?.start ?? previous?.end ?? 0;
  // A move that started before this clip was cut away, so the clip opens on the final position.
  let box = since <= clipStart ? place(current) : blend(place(previous), place(current), smooth((t - since) / ramp));
  const zoom = zooms.find((z) => t > z.start && t < z.end);
  const zoomed = zoom && (zoom.start < clipStart ? Infinity : t - zoom.start);
  if (zoom) box = blend(box, zoomBox(source, view, zoom), smooth(Math.min(zoomed, zoom.end - t) / ramp));
  return box;
}
