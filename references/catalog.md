# Reference catalog

One row per video, one note per row. Pillar and style are separate tags, and both can hold several values.
Search from the repo root, for example `grep -l "style:.*motion-explainer" references/ref*.md` or `grep -ril "progress bar" references/`.

Pillars: `ai-tools`, `software-engineering`, `finance`, `life-at-30`, `career`
Styles: `screen-tutorial`, `motion-explainer`, `talking-head`, `storytelling`, `data-visualization`, `hybrid-tutorial`

| Note | Pillar | Style | Format | Topic | Source | Local file |
|---|---|---|---|---|---|---|
| [ref1](ref1.md) | ai-tools | hybrid-tutorial, talking-head, screen-tutorial | 16:9, 20:06 | Six new product features | [TikTok](https://vt.tiktok.com/ZStr1oLag/) | `sources/ref1.mp4` |
| [ref2](ref2.md) | software-engineering, ai-tools | motion-explainer, screen-tutorial | 9:16, 1:37 | What a browser debugging tool adds for AI agents | [TikTok](https://vt.tiktok.com/ZStr136vM/) | `sources/ref2.mp4` |
| [ref3](ref3.md) | ai-tools | motion-explainer | 9:16, 1:08 | Four steps to edit video with an AI agent | [TikTok](https://vt.tiktok.com/ZStr1fC9m/) | `sources/ref3.mp4` |

No references yet for `finance`, `life-at-30` or `career`.
Local files stay on this machine and are never committed.
