// How a video looks, by content pillar. Add a pillar only after one of its videos was approved.
// maxChars keeps a caption to one line in landscape and two in portrait.
export const PROFILES = {
  "ai-tools": {
    accent: "#ffd84d", // the spoken word and the step number
    highlight: "#ff5c5c", // the outline around one thing at a time
    zoomSeconds: 0.6,
    header: { landscape: { size: 34 }, portrait: { size: 40 } },
    captions: { landscape: { size: 46, maxChars: 52 }, portrait: { size: 54, maxChars: 36 } },
  },
};
