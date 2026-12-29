# Setup and usage

Tested on a MacBook Pro M2 (16 GB), macOS 26.6.2, Node 24.21.0.

## Install

```sh
brew install ffmpeg-full yt-dlp      # ffmpeg-full is keg-only; it brings whisper.cpp
mkdir -p ~/.cache/whisper.cpp
curl -fL -o ~/.cache/whisper.cpp/ggml-large-v3-turbo.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin
shasum -a 1 ~/.cache/whisper.cpp/ggml-large-v3-turbo.bin   # 4af2b29d7ec73d781377bfd1758ca957a807e941
npm ci
./scripts/fetch-skills.sh
```

The first render also downloads Remotion's headless Chrome.

## Versions and licenses

| Tool | Version | License |
|---|---|---|
| Remotion (and `@remotion/*`) | 4.0.552 | [Remotion License](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md): free for individuals and companies of up to 3 people |
| FFmpeg (`ffmpeg-full`) | 9.1 | GPL-3.0-or-later |
| whisper.cpp | 1.9.6 | MIT |
| Whisper large-v3-turbo model | ggml | MIT |
| yt-dlp | 2026.12.12 | Unlicense |
| Official Remotion skills | commit `f5a5c35` | no license file upstream, so they are fetched and not committed |

Not installed: HyperFrames, openai-whisper, OBS Studio.

## Use

Record with Cmd+Shift+5 and put the file in `raw/`. The original is only read.

```sh
node scripts/video.mjs propose raw/demo.mp4 --lang en   # or vi
# review results/demo/timeline.md and contact.jpg, edit edit.json and captions.json
node scripts/video.mjs studio demo                      # optional preview
node scripts/video.mjs render demo                      # landscape.mp4, portrait.mp4, subtitles.srt
```

`edit.json` holds `keeps` (parts to keep), `zooms` (`start`, `end` in source seconds, `x`, `y` from 0 to 1, `scale`) and `portraitFocus`.

Test without a recording: `./scripts/make-sample.sh en` (or `vi`) writes a synthetic clip to `raw/`. Checks: `npm test`, `npm run typecheck`.

## Folders

| Folder | Holds | In git |
|---|---|---|
| `sources/reference/` | reference videos | no |
| `raw/` | recordings before editing | no |
| `results/` | proposals and rendered videos | no |
| `skills/` | project skills; `skills/vendor/` is fetched | own skills only |
| `languages/eng`, `languages/vi` | names whisper should recognise | yes |
| `docs/` | documents | yes |

## Known limits

- Zoom targets are chosen by hand or by the agent from `contact.jpg`. There is no click or cursor tracking.
- Cuts come from silence only. Silent on-screen work longer than 1.2 s is proposed for cutting, so check the keep list.
- Subtitles need review. A synthetic Vietnamese test heard "pods" as "thốt", and the term list did not fix it.
- No webcam layer, audio loudness pass or automatic redaction yet. Check recordings for secrets before publishing.
