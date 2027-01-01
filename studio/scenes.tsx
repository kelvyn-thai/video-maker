// The scene library. Each scene fills the box it is given and picks rows or columns by its shape, so one storyboard is
// composed again for every platform. Add a kind here, in KINDS of storyboard.js, and in SCENES below.
import { Freeze, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Video } from "@remotion/media";
import { clamp, Enter, fit, Heading, Icon, Label, Panel, Rising, useMove, useText, useTone, useView } from "./parts.tsx";
import type { Text, Tone } from "./parts.tsx";
import { revealAt, typing } from "./time.js";

type Shown = { on?: number; after?: number };
const fill = { flex: 1, minHeight: 0, display: "flex" } as const;
const useReveal = () => { const { time, style } = useView(); return (item: Shown, i: number) => revealAt(item, i, time, style.motion.step); };
/** Index of the last thing that has appeared: the one the narration is about. */
const useActive = (items: Shown[]) => { const { t } = useView(); const at = useReveal(); return items.reduce((n, item, i) => (t >= at(item, i) ? i : n), -1); };

const Title = ({ kicker, lines, sub, links }: { kicker?: Text; lines: Text[]; sub?: Text; links?: string[] }) => {
  const { type, style, tall } = useView();
  const say = useText();
  const count = lines.map((l) => say(l).split(" ").length);
  const at = (i: number) => 0.15 + count.slice(0, i).reduce((a, b) => a + b, 0) * style.motion.step * 0.55;
  const done = at(lines.length) + 0.2;
  return (
    <div style={{ ...fill, flexDirection: "column", justifyContent: "center", gap: 20 }}>
      {kicker && <Enter at={0.05}><Label mono size={type.small} color={style.accent} weight={700}>{say(kicker)}</Label></Enter>}
      <div>{lines.map((l, i) => <div key={i} style={{ marginBottom: 10 }}><Rising text={say(l)} size={type.display} at={at(i)} chars={tall ? 11 : 24} /></div>)}</div>
      {sub && <Enter at={done}><Label size={type.body} color={style.muted} style={{ maxWidth: tall ? undefined : 1250 }}>{say(sub)}</Label></Enter>}
      {links && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 18, marginTop: 14 }}>
          {links.map((l, i) => <Enter key={l} at={done + 0.2 + i * style.motion.step}><Panel style={{ padding: "16px 26px" }}><Label mono size={type.small} color={style.accent} weight={700}>{l}</Label></Panel></Enter>)}
        </div>
      )}
    </div>
  );
};

type StatItem = Shown & { value: number; from?: number; max?: number; prefix?: string; suffix?: string; label: Text; as: "ring" | "timer" | "number"; mark?: number; markLabel?: Text; tone?: Tone };
const Stat = ({ title, items }: { title?: Text; items: StatItem[] }) => {
  const { type, style, tall, width, height } = useView();
  const say = useText();
  const at = useReveal();
  const move = useMove();
  const color = useTone();
  const room = height - (title ? type.title * 2.2 : 0);
  const beside = tall && items.length > 1; // portrait: the label stands to the right of a larger ring
  const size = beside ? Math.min(width * 0.47, (room / items.length) * 0.9) : Math.min(width * (tall ? 0.72 : 0.74 / items.length), room * 0.74);
  const r = 44;
  const round = 2 * Math.PI * r;
  return (
    <>
      <Heading text={title} />
      <div style={{ ...fill, flexDirection: tall ? "column" : "row", alignItems: "center", justifyContent: "space-evenly" }}>
        {items.map((item, i) => {
          const k = move(at(item, i) + 0.1, 1.5, "ease");
          const start = item.from ?? (item.as === "timer" ? item.max ?? 0 : 0);
          const value = Math.round(start + (item.value - start) * k);
          const share = clamp((start + (item.value - start) * k) / (item.max ?? 100));
          const tint = color(item.tone);
          return (
            <Enter key={i} at={at(item, i)} style={{ display: "flex", flexDirection: beside ? "row" : "column", alignItems: "center", gap: beside ? 44 : 18, ...(beside ? { width } : { maxWidth: tall ? width : width / items.length - 30 }) }}>
              <div style={{ position: "relative", width: item.as === "number" ? "auto" : size, height: item.as === "number" ? "auto" : size }}>
                {item.as !== "number" && (
                  <svg viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
                    <circle cx="50" cy="50" r={r} fill="none" stroke={style.line} strokeWidth="5" />
                    <circle cx="50" cy="50" r={r} fill="none" stroke={tint} strokeWidth="6.5" strokeLinecap="round" strokeDasharray={`${round * share} ${round}`} transform="rotate(-90 50 50)" />
                    {item.mark !== undefined && <line x1="50" y1="2" x2="50" y2="11.5" stroke={style.ink} strokeWidth="1.6" transform={`rotate(${(item.mark / (item.max ?? 100)) * 360} 50 50)`} opacity={move(at(item, i) + 1.2)} />}
                  </svg>
                )}
                <div style={{ position: item.as === "number" ? "static" : "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                  <Label size={item.as === "number" ? type.display * 1.35 : size * 0.27} weight={style.weight.display} style={{ letterSpacing: "-0.04em", lineHeight: 1.05, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                    {item.prefix}{value}<span style={{ fontSize: "0.55em", color: tint }}>{item.suffix}</span>
                  </Label>
                  {item.markLabel && <Label size={Math.max(24, size * 0.062)} color={style.muted}>{say(item.markLabel)}</Label>}
                </div>
              </div>
              <Label size={beside ? type.title * 0.86 : type.body} weight={style.weight.title} style={{ textAlign: beside ? "left" : "center", lineHeight: 1.2, minWidth: 0 }}>{say(item.label)}</Label>
            </Enter>
          );
        })}
      </div>
    </>
  );
};

type Line = Shown & { cmd?: Text; out?: Text; strong?: boolean };
type Win = Shown & { title: Text; role?: Text; lines: Line[] };
const Terminals = ({ title, windows }: { title?: Text; windows: Win[] }) => {
  const { type, style, tall, t, time, lang } = useView();
  const say = useText();
  const at = useReveal();
  const active = useActive(windows);
  const move = useMove();
  const size = Math.round(type.code * (!tall && windows.length === 3 ? 0.84 : tall && windows.length === 1 ? 1.1 : 1));
  const cursor = Math.floor(t * 2) % 2 === 0;
  return (
    <>
      <Heading text={title} />
      <div style={{ ...fill, flexDirection: tall ? "column" : "row", gap: 26, justifyContent: "center", alignItems: tall ? "stretch" : "center" }}>
        {windows.map((w, i) => {
          const lines = typing(w, lang, time, at(w, i));
          const typed = lines.findLastIndex((l: { start: number }) => t >= l.start);
          const on = i === active;
          const dim = active >= 0 && !on ? move(at(windows[active], active), 0.4) : 0;
          return (
            <Enter key={i} at={at(w, i)} style={{ flex: tall ? "0 1 auto" : 1, minWidth: 0, ...(dim ? { opacity: 1 - dim * 0.42 } : {}) }}>
              <Panel glow={on && windows.length > 1 ? 1 : 0}>
                <div style={{ display: "flex", alignItems: "center", gap: 16, background: style.panelHead, padding: "14px 22px", borderBottom: `2px solid ${style.line}` }}>
                  {windows.length > 1 && <div data-text style={{ width: size * 1.45, height: size * 1.45, borderRadius: 99, background: on ? style.accent : style.line, color: on ? style.onAccent : style.ink, font: `800 ${size * 0.9}px/${size * 1.45}px "Be Vietnam Pro"`, textAlign: "center", flexShrink: 0 }}>{i + 1}</div>}
                  <Label size={size * 1.02} weight={700}>{say(w.title)}</Label>
                  {w.role && <Label size={size * 0.86} color={style.muted} style={{ marginLeft: "auto", textAlign: "right" }}>{say(w.role)}</Label>}
                </div>
                <div style={{ padding: "20px 24px 24px", minHeight: size * 1.55 * Math.min(w.lines.length, tall ? 9 : 5), display: "flex", flexDirection: "column", gap: 5 }}>
                  {w.lines.map((l, n) => {
                    const full = say(l.cmd ?? l.out);
                    const k = clamp((t - lines[n].start) / Math.max(0.01, lines[n].end - lines[n].start));
                    const shown = l.cmd ? Math.round(full.length * k) : t >= lines[n].start ? full.length : 0;
                    return (
                      // The whole line is always laid out, and the part not typed yet is transparent, so nothing jumps.
                      <Label key={n} mono size={size} weight={l.cmd ? 700 : 500} color={l.strong ? style.accent : l.cmd ? style.ink : style.muted} style={{ whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                        {l.cmd && <span style={{ color: style.good, opacity: t >= lines[n].start ? 1 : 0 }}>$ </span>}
                        {full.slice(0, shown)}
                        {n === typed && l.cmd && (k < 1 || cursor) && <span style={{ position: "absolute", width: "0.6em", height: "1.15em", marginTop: "0.1em", background: style.accent, opacity: 0.85 }} />}
                        <span style={{ color: "transparent" }}>{full.slice(shown)}</span>
                      </Label>
                    );
                  })}
                </div>
              </Panel>
            </Enter>
          );
        })}
      </div>
      {/* A drawn terminal must never pass for a recording, least of all for an exam. */}
      <Label size={Math.max(24, type.small * 0.78)} color={style.muted} style={{ marginTop: 16, textAlign: "right", flexShrink: 0 }}>{lang === "vi" ? "Hình minh hoạ, không phải màn hình thật" : "Illustration, not a real screen"}</Label>
    </>
  );
};

type Column = Shown & { label: Text; note?: Text; cards: string[]; tone?: Tone };
/** Numbered cards start in one row, in order, and fly to their column when it is named. */
const Sort = ({ title, columns }: { title: Text; columns: Column[] }) => {
  const { type, style, tall, width, height } = useView();
  const say = useText();
  const at = useReveal();
  const move = useMove();
  const color = useTone();
  const top = type.title * (say(title).length > (tall ? 30 : 46) ? 2.5 : 1.25) + 44; // the heading's height
  const room = height - top;
  const all = columns.flatMap((c, col) => c.cards.map((card, n) => ({ card, col, n }))).sort((a, b) => Number(a.card) - Number(b.card) || 0);
  const gap = 18;
  const chip = Math.min(tall ? 104 : 112, (width - gap * (all.length - 1)) / all.length);
  const trayTop = 6;
  const areaTop = chip + 54;
  const box = tall
    ? (i: number) => ({ left: 0, top: areaTop + i * ((room - areaTop + gap) / columns.length), width, height: (room - areaTop + gap) / columns.length - gap })
    : (i: number) => ({ left: i * ((width + gap * 2) / columns.length), top: areaTop, width: (width + gap * 2) / columns.length - gap * 2, height: room - areaTop });
  const pad = 30;
  const side = tall ? width * 0.35 : 0; // portrait: the cards stand to the right of the label
  const head = tall ? 0 : type.body * 1.4 + (columns.some((c) => c.note) ? type.small * 1.5 : 0) + 20;
  return (
    <>
      <div style={{ height: top, flexShrink: 0 }}><Rising text={say(title)} size={type.title} at={0.12} chars={tall ? 30 : 46} /></div>
      <div style={{ ...fill, position: "relative" }}>
        {columns.map((c, i) => {
          const k = move(at(c, i));
          return (
            <div key={i} data-box={i} style={{ position: "absolute", ...box(i), opacity: 0.35 + 0.65 * k }}>
              <Panel style={{ width: "100%", height: "100%", boxSizing: "border-box", borderColor: k > 0.5 ? color(c.tone) : style.line, padding: `${pad * 0.8}px ${pad}px`, ...(tall && { display: "flex", flexDirection: "column", justifyContent: "center", paddingRight: width - side }) }}>
                <Label size={type.body} weight={700} color={color(c.tone)}>{say(c.label)}</Label>
                {c.note && <Label size={type.small} color={style.muted} style={{ opacity: k }}>{say(c.note)}</Label>}
              </Panel>
            </div>
          );
        })}
        {all.map(({ card, col, n }, i) => {
          const b = box(col);
          const perRow = Math.max(1, Math.floor((b.width - side - pad * 2 + gap) / (chip + gap)));
          const rows = Math.ceil(columns[col].cards.length / perRow);
          const firstRow = tall ? (b.height - rows * (chip + gap) + gap) / 2 : pad * 0.8 + head;
          const k = move(at(columns[col], col) + n * 0.09, 0.6, "move");
          const from = { x: i * (chip + gap), y: trayTop };
          const to = { x: b.left + side + pad + (n % perRow) * (chip + gap), y: b.top + firstRow + Math.floor(n / perRow) * (chip + gap) };
          const tint = color(columns[col].tone);
          return (
            <div key={card} data-text data-in={col} style={{ position: "absolute", left: from.x + (to.x - from.x) * k, top: from.y + (to.y - from.y) * k - Math.sin(Math.PI * k) * 36, width: chip, height: chip, boxSizing: "border-box",
              borderRadius: style.radius * 0.8, border: `3px solid ${k > 0.5 ? tint : style.line}`, background: style.panelHead, color: style.ink, boxShadow: style.shadow,
              font: `800 ${chip * 0.42}px/${chip - 6}px "Be Vietnam Pro"`, textAlign: "center", opacity: move(0.25 + i * 0.05) }}>{card}</div>
          );
        })}
      </div>
    </>
  );
};

type Step = Shown & { label: Text; note?: Text; tag?: Text; tone?: Tone };
const Steps = ({ title, items, check }: { title: Text; items: Step[]; check: boolean }) => {
  const { type, style, tall, width } = useView();
  const say = useText();
  const at = useReveal();
  const active = useActive(items);
  const move = useMove();
  const color = useTone();
  const few = items.length <= 4; // few steps fill a portrait page with larger rows
  const dot = tall ? (items.length > 5 ? 62 : few ? 96 : 78) : 64;
  const columns = tall ? 1 : items.length <= 4 ? items.length : Math.ceil(items.length / 2);
  const body = tall ? type.body * (items.length > 5 ? 0.9 : few ? 1.32 : 1.1) : type.body;
  const mark = (item: Step, i: number, k: number) => (
    <div data-text style={{ width: dot, height: dot, boxSizing: "border-box", borderRadius: check ? style.radius * 0.7 : 99, flexShrink: 0, background: k > 0.4 ? color(item.tone) : style.panel, border: `3px solid ${k > 0.4 ? color(item.tone) : style.line}`,
      color: style.onAccent, font: `800 ${dot * 0.44}px/${dot - 6}px "Be Vietnam Pro"`, textAlign: "center" }}>
      {check ? <svg viewBox="0 0 24 24" width={dot - 6} height={dot - 6}><path d="M6 12.5l4.2 4.2L18.5 8" fill="none" stroke={style.onAccent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="20" strokeDashoffset={20 * (1 - move(at(item, i) + 0.15, 0.4))} /></svg> : k > 0.4 ? i + 1 : ""}
    </div>
  );
  const words = (item: Step, i: number) => (
    <div style={{ minWidth: 0 }}>
      {item.tag && <Label mono size={type.small * 0.9} weight={700} color={color(item.tone)}>{say(item.tag)}</Label>}
      <Label size={tall ? fit(say(item.label), body, 22) : body} weight={i === active ? 700 : 600} style={{ lineHeight: 1.22 }}>{say(item.label)}</Label>
      {item.note && <Label size={type.small} color={style.muted}>{say(item.note)}</Label>}
    </div>
  );
  return (
    <>
      <Heading text={title} />
      {tall ? (
        <div style={{ ...fill, flexDirection: "column", justifyContent: "center" }}>
          {items.map((item, i) => {
            const k = move(at(item, i));
            const next = items[i + 1];
            return (
              <div key={i} style={{ display: "flex", gap: 32, opacity: 0.3 + 0.7 * k, flex: next ? `0 1 ${few ? 205 : 165}px` : "none" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                  {mark(item, i, k)}
                  {next && <div style={{ width: 5, flex: 1, minHeight: 18, background: style.line, borderRadius: 9 }}><div style={{ width: 5, height: `${move(at(next, i + 1) - 0.25, 0.4, "move") * 100}%`, background: color(next.tone) }} /></div>}
                </div>
                <div style={{ paddingBottom: next ? (items.length > 5 ? 14 : 28) : 0, paddingTop: item.note || item.tag ? 0 : dot * 0.12, minWidth: 0 }}>{words(item, i)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ ...fill, flexWrap: "wrap", alignContent: "center", rowGap: 54 }}>
          {items.map((item, i) => {
            const k = move(at(item, i));
            const next = items[i + 1];
            return (
              <div key={i} style={{ width: width / columns, boxSizing: "border-box", paddingRight: 26, opacity: 0.3 + 0.7 * k }}>
                <div style={{ display: "flex", alignItems: "center", marginBottom: 22 }}>
                  {mark(item, i, k)}
                  {next && <div style={{ height: 5, flex: 1, marginLeft: 12, marginRight: -14, background: style.line, borderRadius: 9 }}><div style={{ height: 5, width: `${move(at(next, i + 1) - 0.25, 0.4, "move") * 100}%`, background: color(next.tone) }} /></div>}
                </div>
                {words(item, i)}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

type Bar = Shown & { label: Text; value: number; unit?: Text; note?: Text; tone?: Tone };
const Compare = ({ title, items }: { title: Text; items: Bar[] }) => {
  const { type, style, tall } = useView();
  const say = useText();
  const at = useReveal();
  const move = useMove();
  const color = useTone();
  const most = Math.max(...items.map((i) => i.value), 1);
  const beside = !tall && items.length > 3; // a wide page has no height for a label above every bar
  return (
    <>
      <Heading text={title} />
      <div style={{ ...fill, flexDirection: "column", justifyContent: "space-evenly" }}>
        {items.map((item, i) => {
          const k = move(at(item, i) + 0.15, 1.1);
          return (
            <Enter key={i} at={at(item, i)}>
              {!beside && <Label size={type.body} weight={700}>{say(item.label)}</Label>}
              <div style={{ display: "flex", alignItems: "center", gap: 26, margin: beside ? 0 : "16px 0 12px" }}>
                {beside && <Label size={type.body} weight={700} style={{ width: 380, flexShrink: 0 }}>{say(item.label)}</Label>}
                <div style={{ flex: 1, height: tall ? 76 : 70, background: style.panel, border: `2px solid ${style.line}`, borderRadius: style.radius * 0.7, overflow: "hidden" }}>
                  <div style={{ width: `${(item.value / most) * 100 * k}%`, height: "100%", background: color(item.tone), borderRadius: style.radius * 0.5 }} />
                </div>
                <Label size={type.title} weight={style.weight.display} color={color(item.tone)} style={{ minWidth: tall ? 210 : 300, whiteSpace: "nowrap", lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}>{Math.round(item.value * k)}<span style={{ fontSize: "0.5em" }}> {say(item.unit)}</span></Label>
              </div>
              {item.note && <Label size={type.small} color={style.muted}>{say(item.note)}</Label>}
            </Enter>
          );
        })}
      </div>
    </>
  );
};

const TOKEN = /(#.*$)|("[^"]*"|'[^']*')|(^\s*-?\s*[\w./-]+:)|(\s--?[\w-]+)|(\b\d+(?:Mi|Gi|m|%)?\b)/g;
const Code = ({ title, file, lines }: { title?: Text; file: string; lines: (Shown & { text: string; mark?: "add" | "del" | "focus" })[] }) => {
  const { type, style, tall, t } = useView();
  const at = useReveal();
  const move = useMove();
  const size = Math.round(type.code * (lines.length > 11 ? 0.9 : 1.08));
  const tint = (match: RegExpMatchArray) => (match[1] ? style.muted : match[2] ? style.good : match[3] ? style.accent : match[4] ? style.second : style.warn);
  const colored = (line: string) => {
    const parts = [];
    let end = 0;
    for (const m of line.matchAll(TOKEN)) { parts.push(line.slice(end, m.index), <span key={m.index} style={{ color: tint(m) }}>{m[0]}</span>); end = m.index + m[0].length; }
    return [...parts, line.slice(end)];
  };
  const focused = lines.some((l, i) => l.mark === "focus" && t >= at(l, i));
  return (
    <>
      <Heading text={title} />
      <div style={{ ...fill, flexDirection: "column", justifyContent: "center" }}>
        <Enter at={0.2}>
          <Panel>
            <div style={{ display: "flex", alignItems: "center", gap: 14, background: style.panelHead, padding: "16px 26px", borderBottom: `2px solid ${style.line}` }}>
              <Icon name="file" size={size * 1.1} color={style.muted} /><Label mono size={size * 0.9} weight={700} color={style.muted}>{file}</Label>
            </div>
            <div style={{ padding: "22px 0" }}>
              {lines.map((l, i) => {
                const k = move(at(l, i) * (l.on ? 1 : 0.6), 0.4);
                const mark = l.mark === "add" ? style.good : l.mark === "del" ? style.warn : style.accent;
                return (
                  <div key={i} style={{ display: "flex", gap: 20, padding: `3px ${tall ? 22 : 30}px`, opacity: k * (focused && l.mark !== "focus" ? 0.45 : 1), borderLeft: `8px solid ${l.mark ? mark : "transparent"}`, background: l.mark ? `${mark}1f` : undefined, transform: `translateX(${(1 - k) * -16}px)` }}>
                    <Label mono size={size} color={l.mark === "add" || l.mark === "del" ? mark : style.muted} style={{ width: "1.3em", textAlign: "right", flexShrink: 0, lineHeight: 1.4 }}>{l.mark === "add" ? "+" : l.mark === "del" ? "-" : i + 1}</Label>
                    <Label mono size={size} style={{ whiteSpace: "pre-wrap", lineHeight: 1.4 }}>{colored(l.text)}</Label>
                  </div>
                );
              })}
            </div>
          </Panel>
        </Enter>
      </div>
    </>
  );
};

type FlowNode = Shown & { id: string; label: Text; icon: string; col: number; row: number; tone?: Tone };
/** Boxes on a grid with packets moving along the lines. A tall video turns the grid on its side. */
const Flow = ({ title, nodes, edges, group }: { title?: Text; nodes: FlowNode[]; edges: (Shown & { from: string; to: string })[]; group?: Text }) => {
  const { type, style, tall, width, height, t } = useView();
  const say = useText();
  const at = useReveal();
  const move = useMove();
  const color = useTone();
  const room = height - (title ? type.title * 1.2 + 44 : 0) - 8;
  const cell = (n: FlowNode) => (tall ? { x: n.row, y: n.col } : { x: n.col, y: n.row });
  const across = Math.max(...nodes.map((n) => cell(n).x)) + 1;
  const down = Math.max(...nodes.map((n) => cell(n).y)) + 1;
  const w = Math.min(tall ? 300 : 320, (width / across) * 0.74);
  const h = Math.min(tall ? 170 : 190, (room / down) * 0.68);
  const center = (n: FlowNode) => ({ x: ((cell(n).x + 0.5) * width) / across, y: ((cell(n).y + 0.5) * room) / down });
  const find = (id: string) => nodes.findIndex((n) => n.id === id);
  return (
    <>
      <Heading text={title} />
      <div style={{ position: "relative", width, height: room, flexShrink: 0 }}>
        {group && <div style={{ position: "absolute", inset: 0, border: `3px dashed ${style.line}`, borderRadius: style.radius }}><Label size={type.small} color={style.muted} style={{ position: "absolute", right: 24, bottom: 12 }}>{say(group)}</Label></div>}
        <svg width={width} height={room} style={{ position: "absolute", inset: 0 }}>
          {edges.map((e, i) => {
            const [a, b] = [find(e.from), find(e.to)];
            const [p, q] = [center(nodes[a]), center(nodes[b])];
            const start = Math.max(at(nodes[a], a), at(nodes[b], b), e.on ? at(e, i) : 0) + 0.3;
            const k = move(start, 0.5, "move");
            // From one box's edge to the other's.
            const d = { x: q.x - p.x, y: q.y - p.y };
            const edge = Math.min(Math.abs((w / 2 + 10) / (d.x || 1e-6)), Math.abs((h / 2 + 10) / (d.y || 1e-6)));
            const point = (s: number) => ({ x: p.x + d.x * (edge + (1 - 2 * edge) * s), y: p.y + d.y * (edge + (1 - 2 * edge) * s) });
            const [from, to] = [point(0), point(k)];
            const run = t - start - 0.5;
            return (
              <g key={i}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={style.line} strokeWidth="6" strokeLinecap="round" opacity={k > 0 ? 1 : 0} />
                {run > 0 && [0, 0.5].map((shift) => { const s = ((run / 1.6 + shift) % 1); const c = point(s); return run / 1.6 + shift >= shift && <circle key={shift} cx={c.x} cy={c.y} r="10" fill={style.accent} opacity={Math.min(1, s * 6, (1 - s) * 6)} />; })}
              </g>
            );
          })}
        </svg>
        {nodes.map((n, i) => {
          const c = center(n);
          return (
            <Enter key={n.id} at={at(n, i)} style={{ position: "absolute", left: c.x - w / 2, top: c.y - h / 2, width: w, height: h }}>
              <Panel style={{ width: "100%", height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, padding: 12, borderColor: n.tone ? color(n.tone) : style.line }}>
                <Icon name={n.icon} size={Math.min(64, h * 0.38)} color={color(n.tone)} />
                <Label size={fit(say(n.label), type.small, 14)} weight={700} style={{ textAlign: "center", lineHeight: 1.15 }}>{say(n.label)}</Label>
              </Panel>
            </Enter>
          );
        })}
      </div>
    </>
  );
};

const Repo = ({ title, name, about, files, url, items }: { title?: Text; name: string; about: Text; files: string[]; url: string; items: (Shown & { label: Text })[] }) => {
  const { type, style, tall } = useView();
  const say = useText();
  const at = useReveal();
  const move = useMove();
  return (
    <>
      <Heading text={title} />
      <div style={{ ...fill, flexDirection: tall ? "column" : "row", gap: tall ? 38 : 60, alignItems: tall ? "stretch" : "center", justifyContent: "center" }}>
        <Enter at={0.25} style={{ flex: tall ? "0 0 auto" : 1.15, minWidth: 0 }}>
          <Panel>
            <div style={{ display: "flex", alignItems: "center", gap: 12, background: style.panelHead, padding: "16px 24px", borderBottom: `2px solid ${style.line}` }}>
              {[style.warn, style.accent, style.good].map((c) => <div key={c} style={{ width: 16, height: 16, borderRadius: 99, background: c, opacity: 0.8 }} />)}
              <Label mono size={type.small * 0.84} color={style.muted} style={{ marginLeft: 12 }}>{url}</Label>
            </div>
            <div style={{ padding: tall ? "28px 30px" : "34px 38px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 18 }}><Icon name="folder" size={type.title * 0.8} color={style.accent} /><Label size={fit(name, type.title * 0.82, 18)} weight={style.weight.title}>{name}</Label></div>
              <Label size={type.small * 1.08} color={style.muted} style={{ margin: "14px 0 20px" }}>{say(about)}</Label>
              {files.map((f, i) => (
                <div key={f} style={{ display: "flex", alignItems: "center", gap: 16, padding: "11px 0", borderTop: `2px solid ${style.line}`, opacity: move(0.55 + i * style.motion.step) }}>
                  <Icon name={f.includes(".") ? "file" : "folder"} size={type.small} color={style.second} /><Label mono size={type.small}>{f}</Label>
                </div>
              ))}
            </div>
          </Panel>
        </Enter>
        {items.length > 0 && (
          <div style={{ flex: tall ? "0 0 auto" : 1, minWidth: 0, display: "flex", flexDirection: "column", gap: tall ? 20 : 34 }}>
            {items.map((item, i) => (
              <Enter key={i} at={at(item, i + 3)} style={{ display: "flex", alignItems: "center", gap: 22 }}>
                <Icon name="check" size={type.body * 1.25} color={style.good} /><Label size={type.body} weight={600} style={{ lineHeight: 1.22 }}>{say(item.label)}</Label>
              </Enter>
            ))}
          </div>
        )}
      </div>
    </>
  );
};

/** A part of a video that a person already approved. The command line checks that before the file gets here. */
const Footage = ({ title, file, start, end, zoom, ratio }: { title?: Text; file: string; start: number; end: number; ratio: number; zoom?: { x: number; y: number; scale: number } }) => {
  const { width, height, type } = useView();
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const move = useMove();
  // Nothing after the chosen end is ever shown: a longer scene holds the last chosen frame.
  const last = Math.max(0, Math.floor((end - start) * fps) - 1);
  const room = height - (title ? type.title * 2 : 0);
  const w = Math.min(width, room * ratio);
  const k = zoom ? move(0.8, 0.8, "move") : 0;
  const scale = zoom ? Math.exp(Math.log(zoom.scale) * k) : 1; // even steps to the eye
  return (
    <>
      <Heading text={title} />
      <div style={{ ...fill, alignItems: "center", justifyContent: "center" }}>
        <Enter at={0.1}>
          <Panel style={{ width: w, height: w / ratio }}>
            <Freeze frame={last} active={frame > last}>
              <Video muted src={staticFile(file)} trimBefore={Math.round(start * fps)} style={{ width: "100%", height: "100%", transformOrigin: zoom ? `${zoom.x * 100}% ${zoom.y * 100}%` : undefined, transform: `scale(${scale})` }} />
            </Freeze>
          </Panel>
        </Enter>
      </div>
    </>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the storyboard rules have checked the properties of every kind
export const SCENES: Record<string, React.ComponentType<any>> = { title: Title, stat: Stat, terminals: Terminals, sort: Sort, steps: Steps, compare: Compare, code: Code, flow: Flow, repo: Repo, footage: Footage };
