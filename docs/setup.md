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
| Official Remotion skills | commit `f5a5c35` | no license file upstream, so they are fetched to `~/.cache/video-maker/` and not committed |

Not installed: HyperFrames, openai-whisper, OBS Studio.

## Use

Record with Cmd+Shift+5 and put the file in `~/Documents/video-maker/raw/`. Name it `<pillar>-<topic>.mp4`, for example `career-first-tech-lead-role.mp4`; the results reuse that name. The original is only read.

```sh
node scripts/video.mjs propose demo.mp4 --lang en   # or vi
# in ~/Documents/video-maker/results: review demo-timeline.md and demo-contact.jpg, edit demo-edit.json and demo-captions.json
node scripts/video.mjs studio demo                      # optional preview
node scripts/video.mjs render demo                      # demo-landscape.mp4, demo-portrait.mp4, demo-subtitles.srt
```

`demo-edit.json` holds `keeps` (parts to keep), `zooms` (`start`, `end` in source seconds, `x`, `y` from 0 to 1, `scale`) and `portraitFocus`.

Test without a recording: `./scripts/make-sample.sh en` (or `vi`) writes a synthetic clip to `~/Documents/video-maker/raw/`. Checks: `npm test`, `npm run typecheck`.

## Folders

Folders are one level deep: files sit directly inside, with no subfolders. Media stays outside the repository, in `~/Documents/video-maker/`. Set `VIDEO_MAKER_MEDIA` to use another folder.

| Folder | Holds | In git |
|---|---|---|
| `~/Documents/video-maker/sources/` | reference video files | no |
| `references/` | catalog, one note per reference video, editing profiles | yes |
| `~/Documents/video-maker/raw/` | recordings before editing | no |
| `~/Documents/video-maker/results/` | proposals and rendered videos | no |
| `skills/` | project skills, one file each | yes |
| `languages/` | `eng.txt`, `vi.txt`: names whisper should recognise | yes |
| `docs/` | documents | yes |

## Known limits

- Zoom targets are chosen by hand or by the agent from the contact sheet. There is no click or cursor tracking.
- Cuts come from silence only. Silent on-screen work longer than 1.2 s is proposed for cutting, so check the keep list.
- Subtitles need review. A synthetic Vietnamese test heard "pods" as "thốt", and the term list did not fix it.
- No webcam layer, audio loudness pass or automatic redaction yet. Check recordings for secrets before publishing.
