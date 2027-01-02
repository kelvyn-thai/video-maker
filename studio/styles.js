// How a studio video looks. A style is data only: to add one, add an entry here. No scene knows a style by name.
// One meaning per color: accent is "look here", second is "the other side", good and warn are verdicts.

/**
 * Size, safe box and type sizes per platform. Every scene is composed again for each one, never cropped.
 * The tiktok margins also cover Reels and Shorts. They are estimates for normal posts, because the published figures
 * are for ads and larger (see SAFE in src/timeline.js). captions is the height kept free for captions only.
 */
export const PLATFORMS = {
  tiktok: { width: 1080, height: 1920, safe: { top: 180, right: 150, bottom: 400, left: 64 }, captions: 220, tall: true, maxChars: 34, type: { display: 138, title: 72, body: 44, small: 33, code: 33, caption: 54 } },
  youtube: { width: 1920, height: 1080, safe: { top: 72, right: 110, bottom: 54, left: 110 }, captions: 120, tall: false, maxChars: 56, type: { display: 128, title: 72, body: 40, small: 30, code: 31, caption: 44 } },
  linkedin: { width: 1080, height: 1350, safe: { top: 72, right: 72, bottom: 72, left: 72 }, captions: 190, tall: true, maxChars: 36, type: { display: 128, title: 66, body: 41, small: 32, code: 31, caption: 48 } },
};

export const FONTS = { text: "Be Vietnam Pro", code: "JetBrains Mono" };

const shared = {
  space: 24, // every gap is a multiple of this
  motion: { enter: 0.55, step: 0.14, exit: 0.24, ease: [0.16, 1, 0.3, 1], move: [0.7, 0, 0.2, 1] },
};

export const STYLES = {
  "modern-tech": {
    ...shared,
    ground: "#0a1122", ground2: "#101c3a", panel: "#131f3b", panelHead: "#1b2a4d", line: "#2c3e68",
    ink: "#f1f6ff", muted: "#a3b4d4", accent: "#3fd8ff", second: "#7ea2ff", good: "#4fe3a3", warn: "#ffb65c", onAccent: "#06121f",
    radius: 22, shadow: "0 30px 80px rgba(2,6,18,0.55)", weight: { display: 800, title: 700, body: 500 }, tracking: "-0.025em",
    backdrop: "grid", caption: { background: "rgba(6,11,24,0.82)", ink: "#f1f6ff" },
  },
  "clean-educational": {
    ...shared,
    ground: "#f6f4ee", ground2: "#ece8dd", panel: "#ffffff", panelHead: "#eef1f7", line: "#cfd4e0",
    ink: "#15202f", muted: "#4d5a70", accent: "#0b5fd0", second: "#7a2be8", good: "#08764f", warn: "#b0470a", onAccent: "#ffffff",
    radius: 30, shadow: "0 18px 50px rgba(36,48,72,0.14)", weight: { display: 800, title: 700, body: 500 }, tracking: "-0.02em",
    motion: { ...shared.motion, enter: 0.7 },
    backdrop: "paper", caption: { background: "rgba(21,32,47,0.94)", ink: "#ffffff", accent: "#ffd25e" },
  },
  "cinematic-developer": {
    ...shared,
    ground: "#09090b", ground2: "#1a1512", panel: "#151517", panelHead: "#1f1e21", line: "#37343a",
    ink: "#f8f2e6", muted: "#b0a899", accent: "#ffb224", second: "#ff7a50", good: "#8fd694", warn: "#ff7a50", onAccent: "#1a1000",
    radius: 10, shadow: "0 50px 120px rgba(0,0,0,0.8)", weight: { display: 900, title: 700, body: 400 }, tracking: "-0.035em",
    motion: { ...shared.motion, enter: 0.85, step: 0.2 },
    backdrop: "light", caption: { background: "rgba(9,9,11,0.8)", ink: "#f8f2e6" },
  },
};

const channel = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
/** WCAG contrast of two #rrggbb colors, from 1 to 21. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
