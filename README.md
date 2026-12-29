# video-maker

A local-first, AI-assisted workflow that turns raw screen recordings into polished technical tutorials, YouTube videos, TikTok videos and YouTube Shorts.

## Status

**Proof of concept.** A synthetic screen recording renders to 16:9 and 9:16 with subtitles. Not yet tried on a real recording.

## Workflow

You record the demonstration. AI proposes the edit (cuts, zooms, highlights, captions), you approve the plan, and the workflow renders it. Nothing is published automatically.

## Outputs

- **16:9**: full technical tutorial.
- **9:16**: short vertical video on one topic, typically 30 to 60 seconds.

## Setup and usage

See [docs/setup.md](docs/setup.md).

## Reference library

[references/catalog.md](references/catalog.md) lists reference videos by content pillar and style. [references/profiles.md](references/profiles.md) holds the editing profile for each pillar.

## Recordings and media

Raw recordings, rendered video and audio are never committed. They live in `~/Documents/video-maker/`, and `.gitignore` excludes them here too.

## License

MIT. See [LICENSE](LICENSE).
