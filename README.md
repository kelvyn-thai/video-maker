# video-maker

A local-first, AI-assisted workflow that turns raw screen recordings into polished technical tutorials, YouTube videos, TikTok videos and YouTube Shorts.

## Status

**Working prototype.** A synthetic screen recording becomes a 16:9 video and a separately edited 9:16 short, both with subtitles. Not yet tried on a real recording.

## Workflow

You record the demonstration. AI proposes the edit (cuts, zooms, highlight boxes, step headers, captions, and areas to hide), you approve that exact plan in a terminal, and the workflow renders it. Changing the plan cancels the approval. Nothing is published automatically.

## Outputs

- **16:9**: full technical tutorial.
- **9:16**: short vertical video on one topic, typically 30 to 60 seconds.
- Optional background music, and English and Vietnamese versions of both.

## Setup and usage

See [docs/setup.md](docs/setup.md). `npm run doctor` checks the installation. AI agents start at [AGENTS.md](AGENTS.md).

## Reference library

[references/catalog.md](references/catalog.md) lists reference videos by content pillar and style. [references/profiles.md](references/profiles.md) holds the editing profile for each pillar.

## Recordings and media

Raw recordings, rendered video and audio are never committed. They live in `~/Documents/video-maker/`, and `.gitignore` excludes them here too.

## License

MIT. See [LICENSE](LICENSE).
