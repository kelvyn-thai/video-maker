// The studio template: draws one scene of a storyboard for one platform, language and style. scripts/studio.mjs renders
// every scene as its own piece and joins them, so the background starts and ends each scene at the same position.
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, Composition, continueRender, delayRender, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import "@fontsource/be-vietnam-pro/900.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import { FPS } from "../src/timeline.js";
import { clamp, ViewProvider } from "./parts.tsx";
import type { Text, Time, View } from "./parts.tsx";
import { SCENES } from "./scenes.tsx";
import { FONTS, PLATFORMS, STYLES } from "./styles.js";
import { captionsOf, inLanguage } from "./time.js";

type Props = {
  style: keyof typeof STYLES; platform: keyof typeof PLATFORMS; lang: "en" | "vi"; label?: Text;
  scene: { kind: string; id: string } & Record<string, unknown>; time: Time; index: number; count: number; audit: boolean; fps?: number;
};

const Backdrop = ({ style, drift }: { style: View["style"]; drift: number }) => {
  const at = (x: number, y: number, size: number, color: string, alpha: string) => `radial-gradient(circle at ${x}% ${y}%, ${color}${alpha} 0%, transparent ${size}%)`;
  if (style.backdrop === "paper") {
    return (
      <AbsoluteFill style={{ background: `${at(88 - drift * 7, 8 + drift * 4, 42, style.accent, "1c")}, ${at(6 + drift * 6, 96, 40, style.second, "14")}, linear-gradient(160deg, ${style.ground}, ${style.ground2})` }}>
        <AbsoluteFill style={{ backgroundImage: `linear-gradient(${style.line}55 2px, transparent 2px)`, backgroundSize: "100% 54px", maskImage: "linear-gradient(90deg, transparent, black 30%, transparent)" }} />
      </AbsoluteFill>
    );
  }
  if (style.backdrop === "light") {
    return (
      <AbsoluteFill style={{ background: `${at(82 - drift * 10, -6, 62, style.accent, "30")}, ${at(10, 108 - drift * 6, 46, style.second, "1a")}, linear-gradient(200deg, ${style.ground2}, ${style.ground} 60%)` }}>
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(0,0,0,0.62) 100%)" }} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: `${at(12 + drift * 12, 6, 48, style.second, "38")}, ${at(96 - drift * 10, 88, 46, style.accent, "24")}, linear-gradient(165deg, ${style.ground2}, ${style.ground} 65%)` }}>
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${style.ink}26 2px, transparent 2.4px)`, backgroundSize: "54px 54px", maskImage: "radial-gradient(ellipse at 50% 40%, black, transparent 78%)" }} />
    </AbsoluteFill>
  );
};

const Captions = ({ words, ms, platform, style }: { words: Time["words"]; ms: number; platform: Props["platform"]; style: View["style"] }) => {
  const p = PLATFORMS[platform];
  const page = captionsOf(words, p.maxChars).find((c: { startMs: number; endMs: number }) => ms >= c.startMs && ms < c.endMs) as { words: Time["words"]; startMs: number } | undefined;
  if (!page) return null;
  const look = style.caption as { background: string; ink: string; accent?: string };
  const accent = look.accent ?? style.accent;
  const k = clamp((ms - page.startMs) / 130);
  return (
    <div data-captions style={{ position: "absolute", left: p.safe.left, right: p.safe.right, bottom: p.safe.bottom, height: p.captions - 20, display: "flex", alignItems: "flex-end", justifyContent: "center", textAlign: "center", textWrap: "balance", transform: `scale(${0.96 + 0.04 * k})`, opacity: 0.4 + 0.6 * k }}>
      <span data-text style={{ fontFamily: FONTS.text, fontWeight: 700, fontSize: p.type.caption, lineHeight: 1.42, color: look.ink, background: look.background, padding: "4px 18px", borderRadius: 14, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
        {page.words.map((w, i) => <span key={i} style={{ color: w.strong || (ms >= w.startMs && ms < w.endMs) ? accent : undefined }}>{i ? " " : ""}{w.text}</span>)}
      </span>
    </div>
  );
};

/** Problems of the drawn frame: text that is cut off, leaves its box, or covers other text. */
function audit(root: HTMLElement, box: HTMLElement) {
  const problems: string[] = [];
  const scale = root.getBoundingClientRect().width / root.offsetWidth;
  const limit = box.getBoundingClientRect();
  const list = [...root.querySelectorAll<HTMLElement>("[data-text]")].filter((e) => e.textContent?.trim());
  const named = (e: HTMLElement) => `"${e.textContent!.trim().slice(0, 40)}"`;
  // Only the letters count, not the padding of the boxes around them. The browser reports the full height of the font, so
  // where lines are set tighter than that, the surplus is taken off.
  const rect = (e: HTMLElement) => {
    const boxes: DOMRect[] = [];
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const range = document.createRange(); range.selectNodeContents(walk.currentNode); if (walk.currentNode.textContent?.trim()) boxes.push(range.getBoundingClientRect()); }
    const { fontSize, lineHeight } = getComputedStyle(e);
    const trim = (Math.max(0, parseFloat(fontSize) * 1.27 - parseFloat(lineHeight)) / 2) * scale || 0;
    return { left: Math.min(...boxes.map((r) => r.left)), right: Math.max(...boxes.map((r) => r.right)), top: Math.min(...boxes.map((r) => r.top)) + trim, bottom: Math.max(...boxes.map((r) => r.bottom)) - trim };
  };
  for (const e of list) {
    const inCaptions = e.closest("[data-captions]");
    const edge = inCaptions ? inCaptions.getBoundingClientRect() : limit;
    const r = rect(e);
    const over = Math.max(edge.left - r.left, r.right - edge.right, edge.top - r.top, r.bottom - edge.bottom) / scale;
    if (over > 6) problems.push(`${named(e)} leaves its area by ${Math.round(over)}px`);
    for (let p = e.parentElement; p && p !== box; p = p.parentElement) {
      if (getComputedStyle(p).overflow !== "hidden") continue;
      const c = p.getBoundingClientRect();
      if (Math.max(r.right - c.right, r.bottom - c.bottom, c.left - r.left) / scale > 6) { problems.push(`${named(e)} is cut off`); break; }
    }
  }
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
    if (a.contains(b) || b.contains(a)) return;
    const [p, q] = [rect(a), rect(b)];
    const [x, y] = [Math.min(p.right, q.right) - Math.max(p.left, q.left), Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)];
    if (x / scale > 8 && y / scale > 14) problems.push(`${named(a)} covers ${named(b)}`);
  }));
  for (const e of root.querySelectorAll<HTMLElement>("[data-in]")) { // a card that belongs in a box
    const [card, its] = [e.getBoundingClientRect(), root.querySelector(`[data-box="${e.dataset.in}"]`)!.getBoundingClientRect()];
    if (Math.max(card.right - its.right, card.bottom - its.bottom, its.left - card.left, its.top - card.top) / scale > 1) problems.push(`card ${named(e)} leaves its box`);
  }
  return problems;
}

const Studio = (props: Props) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames: frames, fps } = useVideoConfig();
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("Loading the fonts"));
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const faces = [[FONTS.text, [400, 500, 600, 700, 800, 900]], [FONTS.code, [500, 700]]] as const;
    // Latin and Vietnamese letters are separate files, so both are asked for.
    Promise.all(faces.flatMap(([family, weights]) => weights.map((w) => document.fonts.load(`${w} 40px "${family}"`, "Aaăđếữợ"))))
      .then((loaded) => {
        if (loaded.some((l) => !l.length)) throw new Error("a font of the studio is missing; run npm ci");
        setReady(true);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const problems = props.audit ? audit(root.current!, box.current!) : [];
          if (problems.length) cancelRender(new Error(`LAYOUT ${JSON.stringify(problems)}`));
          else continueRender(handle);
        }));
      }).catch((e) => cancelRender(e));
  }, []);

  const style = STYLES[props.style];
  const platform = PLATFORMS[props.platform];
  const { safe, tall, type } = platform;
  const t = frame / fps;
  const last = props.index === props.count - 1;
  const leaving = last ? 0 : clamp((t - (frames / fps - style.motion.exit)) / style.motion.exit);
  const drift = Math.sin((Math.PI * frame) / Math.max(1, frames - 1));
  const head = type.small + 46;
  const view: View = { t, lang: props.lang, time: props.time, tall, style, type: type as View["type"], width: width - safe.left - safe.right, height: height - safe.top - safe.bottom - head - platform.captions };
  const Scene = SCENES[props.scene.kind];
  const { kind: _, ...own } = props.scene;
  return (
    <ViewProvider value={view}>
      <AbsoluteFill ref={root} style={{ background: style.ground, visibility: ready ? "visible" : "hidden" }}>
        <Backdrop style={style} drift={drift} />
        <div style={{ position: "absolute", left: safe.left, right: safe.right, top: safe.top, height: type.small * 1.4, display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: type.small * 0.5, height: type.small, background: style.accent, borderRadius: 3 }} />
          <div style={{ fontFamily: FONTS.code, fontWeight: 700, fontSize: type.small * 0.88, color: style.muted, whiteSpace: "nowrap" }}>{inLanguage(props.label, props.lang)}</div>
          <div style={{ flex: 1, display: "flex", gap: 7, justifyContent: "flex-end" }}>
            {Array.from({ length: props.count }, (_, i) => (
              <div key={i} style={{ width: Math.min(44, 300 / props.count), height: 7, borderRadius: 9, background: style.line, overflow: "hidden" }}>
                <div style={{ height: 7, width: i < props.index ? "100%" : i > props.index ? 0 : `${(frame / (frames - 1)) * 100}%`, background: style.accent }} />
              </div>
            ))}
          </div>
        </div>
        <div ref={box} style={{ position: "absolute", left: safe.left, top: safe.top + head, width: view.width, height: view.height, display: "flex", flexDirection: "column", opacity: 1 - leaving, transform: `translateY(${-22 * leaving}px)` }}>
          <Scene {...own} />
        </div>
        <Captions words={props.time.words} ms={t * 1000} platform={props.platform} style={style} />
      </AbsoluteFill>
    </ViewProvider>
  );
};

const sample: Props = { style: "modern-tech", platform: "youtube", lang: "en", index: 0, count: 1, audit: false, time: { frames: 60, sentences: [], words: [] }, scene: { id: "sample", kind: "title", lines: ["Studio"] } };
registerRoot(() => (
  <Composition id="scene" component={Studio} defaultProps={sample} fps={FPS} width={1920} height={1080} durationInFrames={60}
    calculateMetadata={({ props }) => ({ width: PLATFORMS[props.platform].width, height: PLATFORMS[props.platform].height, fps: props.fps ?? FPS, durationInFrames: (props.time.frames * (props.fps ?? FPS)) / FPS })} />
));
