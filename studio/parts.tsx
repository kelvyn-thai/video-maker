// Building blocks shared by every scene: the view, movement, text that rises word by word, panels and icons.
// Movement depends only on the frame, so the same input always draws the same picture.
import { createContext, useContext } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Easing } from "remotion";
import { inLanguage } from "./time.js";
import { FONTS, PLATFORMS, STYLES } from "./styles.js";

export type Text = string | { en?: string; vi?: string };
export type Tone = "accent" | "second" | "good" | "warn";
export type Time = { frames: number; sentences: { text: string; start: number; end: number }[]; words: { text: string; strong: boolean; startMs: number; endMs: number; sentence: number }[] };
export type View = {
  t: number; lang: "en" | "vi"; time: Time; tall: boolean; width: number; height: number; // width and height of the scene's own box
  style: (typeof STYLES)[keyof typeof STYLES]; type: (typeof PLATFORMS)["tiktok"]["type"];
};

const Current = createContext<View | null>(null);
export const ViewProvider = Current.Provider;
export const useView = () => useContext(Current)!;
export const useText = () => { const { lang } = useView(); return (text?: Text) => inLanguage(text, lang) as string; };

export const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** 0 before at, 1 after it, along one of the style's two curves. */
export function useMove() {
  const { t, style } = useView();
  const curve = (name: "ease" | "move") => Easing.bezier(...(style.motion[name] as [number, number, number, number]));
  return (at: number, seconds = style.motion.enter, name: "ease" | "move" = "ease") => curve(name)(clamp((t - at) / seconds));
}

/** Smaller type for longer text, in fixed steps, so that it does not depend on measuring. */
export const fit = (text: string, size: number, chars: number) => Math.round(size * (text.length > chars * 2 ? 0.62 : text.length > chars * 1.4 ? 0.74 : text.length > chars ? 0.86 : 1));

/** data-text marks text for the layout audit in index.tsx. */
export const Label = ({ children, size, color, weight, mono, style: extra }: { children: ReactNode; size: number; color?: string; weight?: number; mono?: boolean; style?: CSSProperties }) => {
  const { style } = useView();
  return <div data-text style={{ fontFamily: mono ? FONTS.code : FONTS.text, fontSize: size, lineHeight: 1.32, color: color ?? style.ink, fontWeight: weight ?? style.weight.body, overflowWrap: "anywhere", ...extra }}>{children}</div>;
};

/** A line whose words rise out of their own baseline, one after another. Words between *stars* get the accent. */
export const Rising = ({ text, size, at, weight, color, chars = 99 }: { text: string; size: number; at: number; weight?: number; color?: string; chars?: number }) => {
  const { style } = useView();
  const move = useMove();
  let strong = false;
  return (
    <Label size={fit(text, size, chars)} weight={weight ?? style.weight.display} color={color} style={{ letterSpacing: style.tracking, lineHeight: 1.16 }}>
      {text.split(" ").map((raw, i) => {
        if (raw.startsWith("*")) strong = true;
        const accent = strong;
        if (/\*[^\p{L}\p{N}]*$/u.test(raw)) strong = false;
        return (
          // The clip box is taller than the line, so that Vietnamese marks above and below are not cut.
          <span key={i} style={{ display: "inline-block", overflow: "hidden", padding: "0.24em 0.03em 0.2em", margin: "-0.24em -0.03em -0.2em", marginRight: "0.22em", verticalAlign: "top" }}>
            <span style={{ display: "inline-block", transform: `translateY(${(1 - move(at + i * style.motion.step * 0.55)) * 125}%)`, color: accent ? style.accent : undefined }}>{raw.replaceAll("*", "")}</span>
          </span>
        );
      })}
    </Label>
  );
};

/** Anything that enters as one piece. */
export const Enter = ({ at, children, style: extra, from = 34 }: { at: number; children: ReactNode; style?: CSSProperties; from?: number }) => {
  const k = useMove()(at);
  return <div style={{ opacity: clamp(k * 1.6), transform: `translateY(${(1 - k) * from}px) scale(${0.97 + 0.03 * k})`, ...extra }}>{children}</div>;
};

export const Heading = ({ text }: { text?: Text }) => {
  const { type, tall } = useView();
  const say = useText();
  return text ? <div style={{ flexShrink: 0, marginBottom: tall ? 40 : 44 }}><Rising text={say(text)} size={type.title} at={0.12} chars={tall ? 30 : 46} /></div> : null;
};

export const Panel = ({ children, style: extra, glow = 0 }: { children: ReactNode; style?: CSSProperties; glow?: number }) => {
  const { style } = useView();
  return (
    <div style={{ background: style.panel, border: `2px solid ${glow > 0.5 ? style.accent : style.line}`, borderRadius: style.radius, overflow: "hidden", minWidth: 0,
      boxShadow: glow ? `${style.shadow}, 0 0 ${60 * glow}px ${style.accent}33` : style.shadow, ...extra }}>{children}</div>
  );
};

export const useTone = () => { const { style } = useView(); return (tone?: Tone) => style[tone ?? "accent"]; };

const ICONS: Record<string, ReactNode> = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-5 4-7 8-7s7 2 8 7" /></>,
  balancer: <><circle cx="5" cy="12" r="2.5" /><path d="M7.5 12H12M12 12c0-5 2-7 6-7M12 12h6M12 12c0 5 2 7 6 7" /><path d="M17 3l2 2-2 2M17 10l2 2-2 2M17 17l2 2-2 2" /></>,
  service: <><path d="M12 2.5l8.5 5v9l-8.5 5-8.5-5v-9z" /><circle cx="12" cy="12" r="3" /></>,
  pod: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></>,
  node: <><rect x="3" y="4" width="18" height="6.5" rx="1.5" /><rect x="3" y="13.5" width="18" height="6.5" rx="1.5" /><path d="M7 7.2h.01M7 16.8h.01M11 7.2h6M11 16.8h6" /></>,
  database: <><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  code: <path d="M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16" />,
  check: <><circle cx="12" cy="12" r="9" /><path d="M7.5 12.5l3 3 6-7" /></>,
  box: <rect x="4" y="4" width="16" height="16" rx="3" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  folder: <path d="M3 6.5C3 5.7 3.7 5 4.5 5H9l2 2.5h8.5c.8 0 1.5.7 1.5 1.5v8.5c0 .8-.7 1.5-1.5 1.5h-15c-.8 0-1.5-.7-1.5-1.5z" />,
  file: <><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5" /></>,
};
export const Icon = ({ name, size, color }: { name: string; size: number; color: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, display: "block" }}>{ICONS[name]}</svg>
);
