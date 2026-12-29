// Pure timeline math, shared by the render and the CLI. Times are seconds.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Turn detected silences into the parts to keep. */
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

/** Position of the source video inside a viewport at source time t. */
export function frameAt({ t, zooms, source, view, fit, focus = [0.5, 0.5], ramp = 0.6 }) {
  let zoom = 1;
  let [fx, fy] = focus;
  for (const z of zooms) {
    const k0 = clamp(Math.min(t - z.start, z.end - t) / ramp, 0, 1);
    if (k0 === 0) continue;
    const k = k0 * k0 * (3 - 2 * k0); // smoothstep
    zoom = 1 + (z.scale - 1) * k;
    fx += (z.x - fx) * k;
    fy += (z.y - fy) * k;
    break;
  }
  const base = (fit === "cover" ? Math.max : Math.min)(view.width / source.width, view.height / source.height);
  const width = source.width * base * zoom;
  const height = source.height * base * zoom;
  const place = (size, room, f) => (size <= room ? (room - size) / 2 : clamp(room / 2 - f * size, room - size, 0));
  return { width, height, left: place(width, view.width, fx), top: place(height, view.height, fy) };
}
