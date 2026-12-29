import { Composition, registerRoot, useCurrentFrame, useVideoConfig, AbsoluteFill, Series, staticFile } from "remotion";
import { Video } from "@remotion/media";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { clipFrames, FORMATS, FPS, frameAt, remapCaptions, SAFE, toFrames, totalFrames } from "./timeline.js";

type Area = { start: number; end: number; x: number; y: number; width: number; height: number };
type Props = {
  source: { width: number; height: number };
  keeps: [number, number][];
  zooms: { start: number; end: number; x: number; y: number; scale: number }[];
  focus: Area[];
  redactions: (Area & { mode: "box" | "blur" })[];
  captions: Caption[];
};

// The portrait picture and its captions both stay clear of the areas that TikTok and Shorts cover.
const PORTRAIT_VIEW = { width: 1080, height: 782, top: SAFE.top, left: SAFE.left, right: SAFE.right };
const percent = (n: number) => `${n * 100}%`;

const Clip = ({ start, portrait, ...p }: Props & { start: number; portrait: boolean }) => {
  const { width, height } = useVideoConfig();
  const clipStart = toFrames(start) / FPS;
  const t = clipStart + useCurrentFrame() / FPS;
  const view = portrait ? PORTRAIT_VIEW : { width, height, top: 0 };
  const f = frameAt({ t, clipStart, zooms: p.zooms, focus: p.focus, source: p.source, view });
  return (
    <div style={{ position: "absolute", top: view.top, width: view.width, height: view.height, overflow: "hidden" }}>
      <div style={{ position: "absolute", ...f }}>
        <Video src={staticFile("input.mp4")} trimBefore={toFrames(start)} objectFit="fill"
          style={{ position: "absolute", width: "100%", height: "100%", maxWidth: "none" }} />
        {/* Placed on the source picture, so they follow every zoom. One extra frame on each side covers rounding. */}
        {p.redactions.filter((r) => t >= r.start - 1.5 / FPS && t <= r.end + 1.5 / FPS).map((r, i) => (
          <div key={i} style={{ position: "absolute", left: percent(r.x), top: percent(r.y), width: percent(r.width), height: percent(r.height),
            ...(r.mode === "blur" ? { backdropFilter: `blur(${f.width * 0.02}px)` } : { background: "#30363d" }) }} />
        ))}
      </div>
    </div>
  );
};

const Captions = ({ captions, portrait }: { captions: Caption[]; portrait: boolean }) => {
  const ms = (useCurrentFrame() / FPS) * 1000;
  const { pages } = createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds: portrait ? 1200 : 2500 });
  const page = pages.find((p) => ms >= p.startMs && ms < p.startMs + p.durationMs);
  if (!page) return null;
  return (
    <div style={{ position: "absolute", textAlign: "center",
      ...(portrait ? { left: SAFE.right, right: SAFE.right, bottom: SAFE.bottom } : { left: 60, right: 60, bottom: 50 }) }}>
      <span style={{ font: `700 ${portrait ? 54 : 46}px/1.35 -apple-system, "Helvetica Neue", sans-serif`, color: "white",
        background: "rgba(0,0,0,0.75)", padding: "4px 14px", borderRadius: 10, whiteSpace: "pre-wrap",
        boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
        {page.tokens.map((t, i) => (
          <span key={i} style={{ color: ms >= t.fromMs && ms < t.toMs ? "#ffd84d" : undefined }}>{i ? t.text : t.text.trimStart()}</span>
        ))}
      </span>
    </div>
  );
};

const Tutorial = (p: Props & { portrait: boolean }) => (
  <AbsoluteFill style={{ background: "#0f1115" }}>
    <Series>
      {p.keeps.map((k, i) => (
        <Series.Sequence key={i} durationInFrames={clipFrames(k)}>
          <Clip {...p} start={k[0]} />
        </Series.Sequence>
      ))}
    </Series>
    <Captions captions={remapCaptions(p.captions, p.keeps)} portrait={p.portrait} />
  </AbsoluteFill>
);

const empty: Props = { source: { width: 1920, height: 1080 }, keeps: [[0, 1]], zooms: [], focus: [], redactions: [], captions: [] };

registerRoot(() => (
  <>
    {Object.entries(FORMATS).map(([id, size]) => (
      <Composition key={id} id={id} {...size} fps={FPS} durationInFrames={1}
        component={(p: Props) => <Tutorial {...p} portrait={id === "portrait"} />}
        defaultProps={empty} calculateMetadata={({ props }) => ({ durationInFrames: totalFrames(props.keeps) })} />
    ))}
  </>
));
