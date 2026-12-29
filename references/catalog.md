# Reference catalog

One row per video, one note per row. Pillar and style are separate tags, and both can hold several values.
Search from the repo root, for example `grep -l "style:.*motion-explainer" references/ref*.md` or `grep -ril "progress bar" references/`.

Pillars: `ai-tools`, `software-engineering`, `finance`, `life-at-30`, `career`
Styles: `screen-tutorial`, `motion-explainer`, `talking-head`, `storytelling`, `data-visualization`, `hybrid-tutorial`

| Note | Pillar | Style | Format | Topic | Source | Local file |
|---|---|---|---|---|---|---|
| [ref1](ref1.md) | ai-tools | hybrid-tutorial, talking-head, screen-tutorial | 16:9, 20:06 | Six new product features | [TikTok](https://vt.tiktok.com/ZStr1oLag/) | `~/Documents/video-maker/sources/ref1.mp4` |
| [ref2](ref2.md) | software-engineering, ai-tools | motion-explainer, screen-tutorial | 9:16, 1:37 | What a browser debugging tool adds for AI agents | [TikTok](https://vt.tiktok.com/ZStr136vM/) | `~/Documents/video-maker/sources/ref2.mp4` |
| [ref3](ref3.md) | ai-tools | motion-explainer | 9:16, 1:08 | Four steps to edit video with an AI agent | [TikTok](https://vt.tiktok.com/ZStr1fC9m/) | `~/Documents/video-maker/sources/ref3.mp4` |

## Placeholders

No video and no analysis yet. Each row is replaced when a real reference arrives.

| Placeholder | Pillar | Style | Source |
|---|---|---|---|
| finance-foo | finance | to classify | to add |
| finance-bar | finance | to classify | to add |
| life-at-30-foo | life-at-30 | to classify | to add |
| life-at-30-bar | life-at-30 | to classify | to add |
| career-foo | career | to classify | to add |
| career-bar | career | to classify | to add |

Local files stay on this machine and are never committed.
