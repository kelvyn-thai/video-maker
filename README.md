# video-maker

A local-first, AI-assisted workflow that turns a screen recording, an idea, an article or a script into technical videos for YouTube, TikTok, Reels, Shorts and LinkedIn, in English and Vietnamese.

## Status

**Working prototype**, used on one real recording so far: [what changed for it](docs/benchmark-ckad.md).

## Two ways to work

**The studio** draws a new video from a storyboard: narration, animated scenes, captions, effects, music, and a measured report. In Claude Code:

```
/video-maker-recreate my-recording.mp4 --style modern-tech --platform tiktok,youtube --language vi,en
/video-maker-create article.md --language vi
/video-maker-repurpose my-recording.mp4 --platform tiktok
/video-maker-preview my-video
/video-maker-review my-video.vi-tiktok.mp4
```

See [docs/studio.md](docs/studio.md).

**The editor** keeps your recording and makes it tidier (`/video-maker-enhance`). You record the demonstration. AI proposes the edit (cuts, zooms, highlight boxes, step headers, captions, and areas to hide), you approve that exact plan in a terminal, and the workflow renders it. Changing the plan cancels the approval.

Nothing is ever published automatically.

## Outputs

- **16:9** for YouTube, **9:16** for TikTok, Reels and Shorts, and **4:5** for LinkedIn (studio only). Each is composed for its shape, not cropped.
- Subtitles, optional background music, and English and Vietnamese versions.

## Setup and usage

See [docs/setup.md](docs/setup.md), and [docs/studio.md](docs/studio.md) for the voice. `npm run doctor` checks the installation. AI agents start at [AGENTS.md](AGENTS.md).

## Background

[docs/audit.md](docs/audit.md) lists what the project can do, and what it cannot. [docs/research.md](docs/research.md) says which tools were considered, and why most were not added.

## Reference library

[references/catalog.md](references/catalog.md) lists reference videos by content pillar and style. [references/profiles.md](references/profiles.md) holds the editing profile for each pillar.

## Recordings and media

Raw recordings, rendered video and audio are never committed. They live in `~/Documents/video-maker/`, and `.gitignore` excludes them here too.

## License

MIT. See [LICENSE](LICENSE).
