import { Composition, registerRoot, useCurrentFrame, useVideoConfig, AbsoluteFill, Series, staticFile } from "remotion";
import { Video } from "@remotion/media";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { frameAt, remapCaptions } from "./timeline.js";

type Zoom = { start: number; end: number; x: number; y: number; scale: number };
type Props = {
  video: string;
  source: { width: number; height: number };
  keeps: [number, number][];
  zooms: Zoom[];
  portraitFocus: [number, number];
  captions: Caption[];
};

const FPS = 30;
const frames = (s: number) => Math.round(s * FPS);
const length = ([a, b]: [number, number]) => Math.max(1, frames(b - a));

const Clip = ({ start, portrait, ...p }: Props & { start: number; portrait: boolean }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const view = portrait ? { width, height: 1350, top: 180 } : { width, height, top: 0 };
  const f = frameAt({
    t: start + frame / FPS, zooms: p.zooms, source: p.source, view,
    fit: portrait ? "cover" : "contain", focus: portrait ? p.portraitFocus : [0.5, 0.5],
  });
  return (
    <div style={{ position: "absolute", top: view.top, width: view.width, height: view.height, overflow: "hidden" }}>
      <Video src={staticFile(p.video)} trimBefore={frames(start)} objectFit="fill"
        style={{ position: "absolute", ...f, maxWidth: "none" }} />
    </div>
  );
};

const Captions = ({ captions, portrait }: { captions: Caption[]; portrait: boolean }) => {
  const ms = (useCurrentFrame() / FPS) * 1000;
  const { pages } = createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds: portrait ? 1200 : 2500 });
  const page = pages.find((p) => ms >= p.startMs && ms < p.startMs + p.durationMs);
  if (!page) return null;
  return (
    <div style={{ position: "absolute", left: 60, right: 60, bottom: portrait ? 160 : 50, textAlign: "center" }}>
      <span style={{ font: `700 ${portrait ? 58 : 46}px/1.35 -apple-system, "Helvetica Neue", sans-serif`, color: "white",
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
        <Series.Sequence key={i} durationInFrames={length(k)}>
          <Clip {...p} start={k[0]} />
        </Series.Sequence>
      ))}
    </Series>
    <Captions captions={remapCaptions(p.captions, p.keeps)} portrait={p.portrait} />
  </AbsoluteFill>
);

const empty: Props = { video: "input.mp4", source: { width: 1920, height: 1080 }, keeps: [[0, 1]], zooms: [], portraitFocus: [0.5, 0.5], captions: [] };
const duration = ({ props }: { props: Props }) => ({ durationInFrames: props.keeps.reduce((n, k) => n + length(k), 0) });

registerRoot(() => (
  <>
    {([["Landscape", 1920, 1080], ["Portrait", 1080, 1920]] as const).map(([id, width, height]) => (
      <Composition key={id} id={id} width={width} height={height} fps={FPS} durationInFrames={1}
        component={(p: Props) => <Tutorial {...p} portrait={id === "Portrait"} />}
        defaultProps={empty} calculateMetadata={duration} />
    ))}
  </>
));
