import { Composition, registerRoot, useCurrentFrame, useVideoConfig, AbsoluteFill, Series, staticFile } from "remotion";
import { Video } from "@remotion/media";
import type { Caption } from "@remotion/captions";
import { PROFILES } from "./profiles.js";
import { captionPages, clipFrames, FORMATS, FPS, frameAt, remapCaptions, SAFE, toFrames, totalFrames } from "./timeline.js";

type Area = { start: number; end: number; x: number; y: number; width: number; height: number };
type Format = keyof typeof FORMATS;
type Profile = (typeof PROFILES)[keyof typeof PROFILES];
type Props = {
  profile: keyof typeof PROFILES;
  source: { width: number; height: number };
  keeps: [number, number][];
  zooms: { start: number; end: number; x: number; y: number; scale: number }[];
  focus: Area[];
  highlights: Area[];
  steps: { start: number; end: number; title: string }[];
  redactions: (Area & { mode: "box" | "blur" })[];
  captions: Caption[];
};

// The portrait picture and its captions both stay clear of the areas that TikTok and Shorts cover.
const PORTRAIT_VIEW = { width: 1080, height: 782, top: SAFE.top, left: SAFE.left, right: SAFE.right };
const PORTRAIT_HEADER = 92; // the picture moves down by this much when the short has step headers
const FONT = `-apple-system, "Helvetica Neue", sans-serif`;
const percent = (n: number) => `${n * 100}%`;

const at = (r: { x: number; y: number; width: number; height: number }) =>
  ({ position: "absolute", left: percent(r.x), top: percent(r.y), width: percent(r.width), height: percent(r.height) }) as const;

const Clip = ({ start, format, ...p }: Props & { start: number; format: Format }) => {
  const { width, height } = useVideoConfig();
  const clipStart = toFrames(start) / FPS;
  const t = clipStart + useCurrentFrame() / FPS;
  const profile = PROFILES[p.profile];
  const portrait = format === "portrait";
  const header = portrait && p.steps.length ? PORTRAIT_HEADER : 0;
  const view = portrait ? { ...PORTRAIT_VIEW, top: PORTRAIT_VIEW.top + header, height: PORTRAIT_VIEW.height - header } : { width, height, top: 0 };
  const f = frameAt({ t, clipStart, zooms: p.zooms, focus: p.focus, source: p.source, view, ramp: profile.zoomSeconds });
  const shown = <R extends { start: number; end: number }>(r: R) => t >= r.start && t < r.end;
  const step = p.steps.findIndex(shown);
  return (
    <>
    <div style={{ position: "absolute", top: view.top, width: view.width, height: view.height, overflow: "hidden" }}>
      <div style={{ position: "absolute", ...f }}>
        <Video src={staticFile("input.mp4")} trimBefore={toFrames(start)} objectFit="fill"
          style={{ position: "absolute", width: "100%", height: "100%", maxWidth: "none" }} />
        {p.highlights.filter(shown).map((r, i) => (
          <div key={i} style={{ ...at(r), boxSizing: "border-box", border: `5px solid ${profile.highlight}`, borderRadius: 10,
            opacity: Math.min(1, (t - Math.max(r.start, clipStart)) / 0.2 + 0.2) }} />
        ))}
        {/* Placed on the source picture, so they follow every zoom. One extra frame on each side covers rounding. */}
        {p.redactions.filter((r) => t >= r.start - 1.5 / FPS && t <= r.end + 1.5 / FPS).map((r, i) => (
          <div key={i} style={{ ...at(r), ...(r.mode === "blur" ? { backdropFilter: `blur(${f.width * 0.02}px)` } : { background: "#30363d" }) }} />
        ))}
      </div>
    </div>
    {step >= 0 && (
      <div style={{ position: "absolute", left: portrait ? SAFE.left : 40, right: portrait ? SAFE.right : 40, top: portrait ? SAFE.top : 32,
        font: `700 ${profile.header[format].size}px/1.3 ${FONT}`, color: "white", whiteSpace: "nowrap" }}>
        <span style={{ background: "rgba(15,17,21,0.92)", padding: "8px 18px", borderRadius: 12 }}>
          <span style={{ color: profile.accent }}>{step + 1}/{p.steps.length}</span> {p.steps[step].title}
        </span>
      </div>
    )}
    </>
  );
};

const Captions = ({ captions, format, profile }: { captions: Caption[]; format: Format; profile: Profile }) => {
  const ms = (useCurrentFrame() / FPS) * 1000;
  const { size, maxChars } = profile.captions[format];
  const page = captionPages(captions, maxChars).find((p) => ms >= p.startMs && ms < p.endMs);
  if (!page) return null;
  return (
    <div style={{ position: "absolute", textAlign: "center",
      ...(format === "portrait" ? { left: SAFE.right, right: SAFE.right, bottom: SAFE.bottom } : { left: 60, right: 60, bottom: 50 }) }}>
      <span style={{ font: `700 ${size}px/1.35 ${FONT}`, color: "white",
        background: "rgba(0,0,0,0.75)", padding: "4px 14px", borderRadius: 10, whiteSpace: "pre-wrap", overflowWrap: "anywhere",
        boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
        {page.words.map((w, i) => (
          <span key={i} style={{ color: ms >= w.startMs && ms < w.endMs ? profile.accent : undefined }}>{i ? " " : ""}{w.text.trim()}</span>
        ))}
      </span>
    </div>
  );
};

const Tutorial = (p: Props & { format: Format }) => (
  <AbsoluteFill style={{ background: "#0f1115" }}>
    <Series>
      {p.keeps.map((k, i) => (
        <Series.Sequence key={i} durationInFrames={clipFrames(k)}>
          <Clip {...p} start={k[0]} />
        </Series.Sequence>
      ))}
    </Series>
    <Captions captions={remapCaptions(p.captions, p.keeps)} format={p.format} profile={PROFILES[p.profile]} />
  </AbsoluteFill>
);

const empty: Props = { profile: "ai-tools", highlights: [], steps: [], source: { width: 1920, height: 1080 }, keeps: [[0, 1]], zooms: [], focus: [], redactions: [], captions: [] };

registerRoot(() => (
  <>
    {(Object.keys(FORMATS) as Format[]).map((id) => (
      <Composition key={id} id={id} {...FORMATS[id]} fps={FPS} durationInFrames={1}
        component={(p: Props) => <Tutorial {...p} format={id} />}
        defaultProps={empty} calculateMetadata={({ props }) => ({ durationInFrames: totalFrames(props.keeps) })} />
    ))}
  </>
));
