# Studio: drawn videos from a storyboard

The studio turns one file, a storyboard, into finished videos: narration, animated scenes, captions, effects, music, a check of the result and a report. It works next to the recording editor described in [setup.md](setup.md).

| You have | Use |
|---|---|
| A recording you want to keep as it is, but tidier | the editor: `propose`, `check`, `approve`, `render` |
| An idea, an article, a script, or a recording whose content deserves a better video | the studio |
| A recording with good demonstrations, to use inside a new video | both: edit and approve it first, then use it as `footage` |

## Quick start

In Claude Code: `/video-maker-recreate my-recording.mp4`, `/video-maker-create notes.md`, `/video-maker-repurpose my-recording.mp4`. The agent writes the storyboard, asks you to confirm the direction and a preview, renders it and looks at the result. Add `--auto` to one of these commands to skip the questions.

By hand:

```sh
node scripts/studio.mjs new my-video                 # ~/Documents/video-maker/projects/my-video.json
node scripts/studio.mjs check my-video               # speaks, draws every scene once, reports text that does not fit
node scripts/studio.mjs render my-video --preview    # half size, 15 frames a second
node scripts/studio.mjs render my-video --platform tiktok,youtube --lang vi,en
```

Results are in `~/Documents/video-maker/results/`: `my-video.vi-tiktok.mp4`, `.srt` and `.jpg` (one frame per scene), and `my-video-report.md`.

| Command | Options |
|---|---|
| `new <id>` | `--style` |
| `check <id>` | `--platform`, `--lang`, `--style` |
| `render <id>` | the same, `--preview`, `--replace` |
| `review <file in results/>` | |
| `analyze <name>` | measures a recording after `propose` and suggests cuts; it changes nothing |

`--platform` is `tiktok` (default; also for Reels and Shorts, 1080x1920), `youtube` (1920x1080) or `linkedin` (1080x1350). `--lang` is `vi`, `en` or both, by default every language with a voice. `--style` overrides the storyboard's style and adds its name to the file name. `render` exits with 2 when the video is finished but a check failed.

Set `VIDEO_MAKER_MEDIA` to use another media folder, and `VIDEO_MAKER_CONCURRENCY` to change how many browser tabs draw at once.

## Install the voice

MagpieTTS by NVIDIA runs on the computer, needs no account, and allows commercial use. Download [NeMo-Speech 0.4.0 for macOS](https://github.com/NVIDIA/NeMo-Speech.cpp/releases/tag/v0.4.0) (Metal), compare its checksum with the one on that page, and unpack it into `~/.cache/video-maker/nemo-speech/`, so that `bin/nemo-speech` is inside. Then `~/.cache/video-maker/nemo-speech/bin/nemo-speech pull magpie` downloads the models (about 0.7 GB). `npm run doctor` shows whether it is found.

## The storyboard

`projects/<id>.json`. Every language has the same scenes and the same number of sentences. A text is either one string for all languages, or `{ "en": "...", "vi": "..." }`.

| Field | Meaning |
|---|---|
| `style` | `modern-tech`, `clean-educational` or `cinematic-developer` |
| `title`, `label` | the title for the report; the small name in the corner |
| `voices.en`, `voices.vi` | `{ "provider": "magpie", "voice": "John", "speed": 1 }` |
| `music` | `{ "track": "calm", "below": 18 }`: a track id or a mood, and how many LU it sits under the voice. Leave it out for none |
| `sfx` | `false` turns the sound effects off |
| `sources` | `{ "id", "where" }`: a https link, or a part of a recording such as `"talk.mp4 61-85"` in seconds |
| `scenes` | the scenes, in order |

Every scene has an `id` and a `kind`, and may have:

| Field | Meaning |
|---|---|
| `say` | the narration, one string per sentence. `*Stars*` color a word in the caption and are not spoken |
| `from` | ids of the sources that support the scene. Required when it says something |
| `hold` | extra seconds at the end |
| `seconds` | the least length. Required without `say` |

The length of a scene follows from its narration. An item with `"on": 2` appears with the second sentence.

| Kind | Shows | Main fields |
|---|---|---|
| `title` | one big statement | `lines` (up to 3), `kicker`, `sub`, `links` |
| `stat` | one to three counted numbers | `items`: `value`, `label`, `as` (`ring`, `timer`, `number`), `from`, `max`, `mark` |
| `terminals` | one to three terminals that type | `windows`: `title`, `role`, `lines` (`cmd` or `out`) |
| `sort` | numbered cards that move into groups | `columns`: `label`, `note`, `cards` |
| `steps` | a list, roadmap or checklist (`"check": true`) | `items`: `label`, `note`, `tag` |
| `compare` | two to five bars | `items`: `label`, `value`, `unit`, `note` |
| `code` | a file, with lines added, removed or in focus | `file`, `lines`: `text`, `mark` |
| `flow` | a diagram with moving packets | `nodes` (`id`, `label`, `icon`, `col`, `row`), `edges`, `group` |
| `repo` | a repository card | `name`, `about`, `files`, `url`, `items` |
| `footage` | part of an approved video of yours | `video`, `format`, `start`, `end`, `zoom` |

`studio/storyboard.js` is the exact definition. A mistake is reported with the scene's id.

Terminals are always labelled as an illustration. `footage` accepts only a video that was approved and rendered by the recording editor and has not changed since, so a raw recording with private details cannot get in. Keys, email addresses, home folders, private network addresses and the words in `~/Documents/video-maker/private-terms.txt` (one per line, for example a client's name) are refused anywhere in a storyboard.

## Voices

| Provider | Cost | Notes |
|---|---|---|
| `magpie` | free, local | Aria, Jason, John, Leo, Sofia. John is the default: a male voice at about 120 Hz. English speakers by origin, so the Vietnamese has no Southern accent |
| `recorded` | free | your own voice. `check` lists the sentences to read; save each as `~/Documents/video-maker/voice/<voice>.<lang>-001.wav` and so on |
| `azure` | paid, about $15 per million characters | `vi-VN-NamMinhNeural`, for example. Needs `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`; the cost is printed before it starts. **Written from the documentation and not tried**, because no key was available |
| `say` | free, macOS | personal, non-commercial use only |
| `piper` | free, local | every voice has its own license |

Every take is transcribed by whisper and compared with the script. When more than 20% of the letters differ, Magpie speaks it again with another seed, three times at most. The report lists what is still different. This finds wrong, missing and extra words. It does not tell whether a voice sounds pleasant.

Numbers, `%` and ranges become words (`scripts/spoken.mjs`), and technical names are replaced from `languages/say-en.txt` and `languages/say-vi.txt`, one `written = spoken` per line. Captions keep the written form. Add a name only after hearing it go wrong: Magpie reads "Kubernetes", "GitHub" and "terminal" correctly in Vietnamese without help.

To add a provider, add an entry to `PROVIDERS` in `scripts/voice.mjs`, a branch to `say` inside `speakAll`, and its name to `voice` in `studio/storyboard.js`.

## Music and effects

`node scripts/video.mjs music` composes four tracks: `calm`, `warm`, `modern` and `inspirational`. Own tracks: see [the music skill](../skills/video-maker-background-music.md). The five effects (`key`, `tick`, `pop`, `chime`, `sweep`) are computed in `scripts/sound.mjs` and placed by `cues` in `studio/time.js`, so they always match the picture. Nothing is downloaded, and everything is original.

The voice is set to -16 LUFS, the music goes down while someone speaks, and the finished video is brought to -14 LUFS with peaks below -1 dBTP.

## Styles

A style is an entry in `studio/styles.js`: colors, corner radius, shadow, font weights, movement and backdrop. Copy one, change it, and use its name. `npm test` checks that every text color can be read on every surface. No scene needs to change. A new backdrop also needs a branch in `Backdrop` in `studio/index.tsx`.

Be Vietnam Pro and JetBrains Mono are installed with npm and have all Vietnamese letters.

## How it works

```
storyboard ─ validate ─ speak ─ time ─┬─ draw each scene ─ join ─┐
                          │           └─ effects + music ─ mix ──┴─ level ─ measure ─ report
                          └ listen, retry
```

| File | Does |
|---|---|
| `studio/storyboard.js` | the shape and rules of a storyboard |
| `studio/time.js` | when everything happens. Picture, captions and effects all read it |
| `studio/styles.js`, `parts.tsx`, `scenes.tsx`, `index.tsx` | styles and platforms, building blocks, the ten kinds, the page and the layout audit |
| `scripts/studio.mjs` | the command: cache, drawing, joining, mixing, report |
| `scripts/voice.mjs`, `spoken.mjs`, `sound.mjs`, `review.mjs`, `analyze.mjs` | narration; pronunciation; effects and mix; measurements of a video; measurements of a recording |

Every sentence, scene and mix is kept in `cache/` under a hash of all that shapes it. A new voice redraws the scenes of that language only, other music redraws nothing, and an interrupted render continues where it stopped. Delete `cache/` at any time to free space.

The layout audit runs in the browser on the finished frame of every scene, and stops the render when text leaves its area, is cut off, or covers other text.

`src/` is not used for drawing here and was not changed, so existing approvals stay valid.

### Add a kind of scene

1. Add its fields to `KINDS` in `studio/storyboard.js`.
2. Write the component in `studio/scenes.tsx` and add it to `SCENES`. Take colors, sizes and times from `useView`, use `useReveal` for when things appear, and put text in `Label`, so that the audit sees it.
3. If it can outlast its narration, add it to `animationEnds` in `studio/time.js`; for sounds, to `cues`.
4. `check` a storyboard that uses it on all three platforms.

## Problems

| Message or symptom | Do this |
|---|---|
| `the layout has problems` | shorten that text, or use fewer items |
| `no approved landscape video` | the recording needs `check`, your `approve` and `render` first |
| `the magpie voice cannot be used` | install it (above), or choose another provider |
| `Listen to this vi sentence` | play the file; if a name is wrong, add it to `languages/say-vi.txt` |
| `was not made by this command, or was edited` | move the video or its `.srt` away, or add `--replace`. Videos made before captions were checked need it once |
| `less than 0.8 GB of disk space is free` | delete `cache/` in the media folder |
| a render stands still after the Mac slept | stop it and run it again; finished scenes are kept. `caffeinate -i` prevents it |

## Limits

- No automatic check knows whether a voice sounds natural, music fits or a video is interesting. Watch it before you publish it.
- Word highlighting in captions is estimated from word length within each measured sentence.
- The TikTok, Reels and Shorts margins are estimates for normal posts; the platforms publish figures for ads only.
- There is no cursor tracking, and no 3D scene. [research.md](research.md) says why.
- TikTok and YouTube ask creators to label realistic AI-generated content. Check their current rules for a synthetic voice before publishing.
