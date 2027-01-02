# Setup and usage

This page covers installation and the recording editor. For videos drawn from a storyboard, see [studio.md](studio.md).

Tested on a MacBook Pro M2 (16 GB), macOS 26.6.2, Node 24.21.0. Node 24 to 26 is supported (`.node-version` holds the main one). Remotion needs macOS 15 or later.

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

The first `check` also downloads Remotion's headless Chrome. To download it now, run `npx remotion browser ensure`.

Then run `npm run doctor`. It checks Node, the npm packages, FFmpeg, whisper-cli, the model's checksum, Chrome and the media folders, and says how to fix what is missing.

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
# in ~/Documents/video-maker/results: read demo-timeline.md, look at demo-contact.jpg and every demo-privacy-*.jpg,
# then edit demo-edit.json and demo-captions.json
node scripts/video.mjs check demo                   # writes demo-review.md, demo-check-landscape.jpg and demo-check-portrait.jpg
node scripts/video.mjs approve demo                 # you, in your own terminal
node scripts/video.mjs render demo                  # demo-landscape.mp4 and .srt, demo-portrait.mp4 and .srt
```

A recording must be a file inside `raw/`. The command takes its name, not a full path.

### The edit plan

Times are seconds in the recording. Positions and sizes are fractions of the picture, from 0 to 1.

| Field in `demo-edit.json` | Meaning |
|---|---|
| `landscape.keeps`, `portrait.keeps` | parts to keep as `[start, end]`, independent for each video |
| `zooms` (both) | `start`, `end`, `x`, `y` (what to centre) and `scale` from 1 to 4 |
| `highlights` (both) | outline around one area at a time: `start`, `end`, `x`, `y` (top left corner), `width`, `height`. In portrait it must be inside the focus area shown at that time |
| `steps` (both) | header such as "1/3 Deploy": `start`, `end` and a `title` of up to 40 characters. The number is added for you |
| `profile` | the look (colors, caption size, zoom speed), from `src/profiles.js`. Only `ai-tools` exists |
| `captions` (both, optional) | replaces the shared transcript in that video only |
| `portrait` | `null` for no short. Otherwise it also has a `topic` and `focus`. Its keeps must total 30 to 60 s, unless `"allowAnyLength": true` |
| `portrait.focus` | areas with `start`, `end`, `x`, `y` (top left corner), `width`, `height`. Each is fully visible and clear of the app's buttons. A zoom cannot run during one. When the area changes inside a clip, the picture moves to it in 0.6 s. Without one the whole screen is shown small |
| `privacy.findings` | confidential things: `start`, `end`, `where` (`screen` or `audio`), `note`, `resolution` (`open`, `redacted`, `cut` or `accepted`) and `reason` |
| `privacy.redactions` | areas hidden in both videos: like a focus area, plus `mode`: `box`, or `blur`, which hides less |
| `privacy.reviewed` | set to `true` after looking through all privacy sheets and the transcript |

### Background music

Optional, per video. `node scripts/video.mjs music` composes four original tracks into `~/Documents/video-maker/music/`. Add `"music": { "track": "sound-01" }` to `<name>-edit.json`; leave it out, or use `null`, for none. `below` (10 to 30, default 16) is how far under the narration it sits, and it drops further while someone speaks. It fades in over 2 s and out over 3 s. See `skills/video-maker-background-music.md`.

### English and Vietnamese versions

Optional, after the edit is ready. `localize <name> --lang vi` writes `<name>.vi-script.json`; translate it, then run `check`, `approve` and `render` with `--lang vi`. See `skills/video-maker-multilingual.md`.

| Voice provider | Needs | License and limits |
|---|---|---|
| `original` | nothing | the recording's own sound; for the other language you get translated subtitles only |
| `say` | macOS, with the Samantha and Linh voices | personal, non-commercial use only (macOS license, "System Voices") |
| `magpie` | see [studio.md](studio.md). The default when it is installed | NVIDIA Open Model License: commercial use allowed |
| `piper` | `uv tool install piper-tts`, and a voice `<voice>.onnx` with its `.onnx.json` in `~/.cache/piper/` | Piper is GPL-3.0; every voice has its own dataset license, so read its `MODEL_CARD`. Not tried against a real Piper install yet |

Paid cloud voices are not included. OpenAI's Speech API models are [deprecated, with shutdown on 6 January 2027](https://developers.openai.com/api/docs/deprecations).

### Sound

`propose` warns when the sound is missing, silent, very quiet or may be distorted. `render` brings each video to -14 LUFS with peaks below -1 dBTP, a common level for online video. YouTube publishes no exact number.

### Approval and retries

- `approve` works only for a person at a terminal, and only when the privacy review is finished and the check frames are current. It covers the exact recording, plan, captions and video template (`src/`). Any change cancels it. It prevents accidents; it cannot stop someone who deliberately forges the file.
- A stopped `propose` or `render` continues when you run it again. Finished parts are kept.
- Existing files are never replaced unless you add `--replace`. `propose --replace` keeps the old plan and captions as `-backup-` files.

Test without a recording: `./scripts/make-sample.sh en` (or `vi`) writes a synthetic clip to `~/Documents/video-maker/raw/`. Checks: `npm test`, `npm run typecheck`. GitHub Actions runs both on Node 24 and 26 and draws still frames of a synthetic recording. It does not test Whisper or render a full video.

## Folders

Folders are one level deep: files sit directly inside, with no subfolders. Media stays outside the repository, in `~/Documents/video-maker/`. Set `VIDEO_MAKER_MEDIA` to use another folder.

| Folder | Holds | In git |
|---|---|---|
| `~/Documents/video-maker/sources/` | reference video files | no |
| `references/` | catalog, one note per reference video, editing profiles | yes |
| `~/Documents/video-maker/raw/` | recordings before editing | no |
| `~/Documents/video-maker/results/` | proposals and rendered videos | no |
| `~/Documents/video-maker/music/` | background tracks and `catalog.json` | no |
| `~/Documents/video-maker/projects/`, `voice/` | storyboards, and your own narration | no |
| `~/Documents/video-maker/cache/` | finished sentences, scenes and mixes of the studio; safe to delete | no |
| `~/Documents/video-maker/voices.json` | the saved voice for each language | no |
| `src/`, `scripts/` | template, plan rules and look; commands and tests | yes |
| `studio/` | storyboard rules, styles and scenes of the studio | yes |
| `skills/` | project skills, one file each | yes |
| `languages/` | `eng.txt`, `vi.txt`: names whisper should recognise; `say-en.txt`, `say-vi.txt`: how names are spoken | yes |
| `docs/` | documents | yes |

## Known limits

- Zoom targets are chosen by hand or by the agent from the contact sheet. There is no click or cursor tracking.
- A silent part is cut only when the picture is also still. Silent loading screens are kept and listed in the timeline, so cut those by hand.
- Speech far quieter than the rest (about 20 dB) is treated as silence and is not transcribed. In a noisy recording the threshold is 16 dB above the noise.
- Word times were within 0.11 s at the start and end of each spoken part in one synthetic English test. Real speech with noise or music is not measured yet.
- The tool checks that a finding's time is covered by a hidden area, not that the area is in the right place. The check frames show that.
- The privacy sheets show a frame every 5 s and one at each visible change, at most one per second. Something shown for less time can be missed.
- The portrait margins are conservative estimates. TikTok and YouTube publish figures for ads, not for normal posts.
- Subtitles need review. A synthetic Vietnamese test heard "pods" as "thốt", and the term list did not fix it.
- A translated version keeps the cuts: narration that is too long is sped up by at most 1.25x, and beyond that `check` asks for shorter text. The video is never stretched.
- The highlighted word in translated captions is estimated from word length.
- No webcam layer, noise removal or automatic detection of secrets yet.
