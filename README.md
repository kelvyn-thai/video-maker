# video-maker

A local-first, AI-assisted workflow that turns raw screen recordings into polished technical tutorials, YouTube videos, TikTok videos and YouTube Shorts.

## Status

**Planned. Nothing works yet.** This repository is a skeleton: no pipeline code, scripts or templates.

## Planned workflow

You record the demonstration. AI proposes the edit (cuts, zooms, highlights, captions), you approve the plan, and the workflow renders it. Nothing is published automatically.

## Planned outputs

- **16:9**: full technical tutorial.
- **9:16**: short vertical video on one topic, typically 30 to 60 seconds.

## Folder layout

```
docs/       notes and design decisions
scripts/    processing steps (none yet)
templates/  reusable video templates (none yet)
```

## Setup

There is nothing to install yet. Clone the repository:

```
git clone https://github.com/kelvyn-thai/video-maker.git
```

## Recordings and media

Raw recordings, rendered video and audio are never committed. `.gitignore` excludes them.

## License

MIT. See [LICENSE](LICENSE).
