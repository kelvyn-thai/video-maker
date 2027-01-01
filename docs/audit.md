# Audit: video-maker before the studio

State of `main` at commit `1e6dfdd` (1 January 2027), what was missing, and what was done about it. "Before" was checked in the code and by running it: 47 of 47 tests passed, and a real 6:42 recording went through `propose`.

## What was there

`propose` reads a recording, transcribes it, finds silent and still parts, and writes an edit plan with a contact sheet and privacy frames. An agent edits the plan. `check` draws still frames, a person approves, and `render` makes a landscape video and a portrait short with Remotion and FFmpeg. Music, and English and Vietnamese versions with a system voice, were optional.

Its strengths were kept unchanged: the recording is never written to, an approval covers the exact recording, plan, captions and template, unfinished files are never delivered, and every command can be run again after it stopped.

Its limit was the picture. It could cut, zoom, outline and caption a recording, and nothing else. A still recording stayed a still video.

## Capabilities

Before and now: **yes**, **part**, **no** or **broken**.

| Capability | Before | Evidence | Now |
|---|---|---|---|
| Screen recording, voice in the recording | yes | `propose` in `scripts/video.mjs` | yes |
| Idea, script, article as input | no | only files in `raw/` were accepted | yes: storyboard, written by an agent |
| Several recordings in one video | no | one input per plan | part: several approved videos as `footage` |
| Transcript with word times | yes | `transcribe`, whisper.cpp | yes |
| Silence detection | **broken** on quiet recordings | the real recording (-30 LUFS) gave 0 pauses, and whisper then repeated itself in loops | yes: the threshold follows the measured noise floor, `silenceLevel` in `scripts/ffmpeg.mjs` |
| Still parts, picture changes | yes | freeze detection in `propose` | yes, with a report: `studio.mjs analyze` |
| Filler words, second takes | no | | part: reported, never cut alone; never beside a command |
| Reading text on screen, finding secrets | no | a person or agent looks at the privacy frames | no. Storyboards are checked for known patterns and private terms |
| Topics, hooks, story, structure | part | one script skill | part: a storyboard skill. Its quality depends on the agent |
| Cuts, zoom, outline, step headers, hiding areas | yes | `src/plan.js`, `src/timeline.js` | yes, unchanged |
| Cursor tracking | no | | no |
| Landscape and portrait composed separately | yes | independent keeps and focus areas | yes, and each scene is laid out again for three sizes |
| Animation, diagrams, terminals, code, numbers | no | the template shows a video and overlays | yes: ten kinds of scene |
| Visual styles | part | one profile | yes: three styles for the studio |
| Natural narration | part | macOS voices only, for private use only; Piper never tried | part: MagpieTTS, checked by transcription; no Southern accent |
| Pronunciation of names and numbers | no | | yes: `scripts/spoken.mjs`, two dictionaries |
| Choice of providers | part | `say` and `piper` | yes: also `magpie`, `recorded` and `azure` (not tried) |
| Music with ducking | yes | `scripts/audio.mjs`, two calm tracks | yes, four moods |
| Sound effects | no | | yes: five, computed |
| Loudness and peaks | yes | `normalize`, -14 LUFS | yes, and measured afterwards |
| Noise reduction | no | | no |
| Resuming, no overwriting | yes | `scripts/media.mjs` | yes |
| Cache per scene, sentence and mix | no | a change drew the whole video again | yes |
| Preview quality | part | still frames only | yes: `--preview` |
| Check of the finished video | part | size and number of frames | yes: 15 measurements and a report, `scripts/review.mjs` |
| Check that text fits | no | a person looks at still frames | yes: layout audit in the browser |
| Publishing | no, on purpose | | no, on purpose |

## Gaps, and what closed them

| Gap | Solution | Reused | Priority | Effort |
|---|---|---|---|---|
| Nothing but the recording on screen | storyboard with drawn scenes | Remotion, `src/timeline.js` | high | large |
| Silence found by a fixed threshold | threshold from the noise floor | FFmpeg `silencedetect` | high | small |
| Robotic narration | a neural voice on the computer, and checked takes | whisper.cpp | high | medium |
| No proof that a result is good | measurements after every render | FFmpeg, whisper.cpp | high | medium |
| Slow changes | hashes per scene, sentence and mix | the idea of `approvalHash` | medium | medium |
| One kind of music, no effects | two more moods, five effects | `scripts/make-music.mjs` | medium | small |
| Nobody knows what to cut | analysis report | `propose`, freeze detection | medium | small |
| 3D, EffectCraft | not added, see [research.md](research.md) | | low | medium |

## Skills

| Skill | Decision |
|---|---|
| `video-edit`, `add-reference`, `video-maker-generate-video-script`, `video-maker-multilingual` | kept |
| `video-maker-background-music` | extended with moods and sound effects |
| `video-maker-recreate`, `video-maker-storyboard`, `video-maker-voice`, `video-maker-quality-review` | new |

The plan for this work named fifteen skills. Most are code, not instructions: analysis, motion graphics, technical animation, sound effects and rendering run without an agent having to read anything. Strategy, story and art direction are decided together, in one storyboard, so they are one skill.

## Architecture

Before:

```
recording ─ propose ─ plan ─ check ─ approve ─ render ─ video
```

Now, with the first line unchanged:

```
recording ─ propose ─ plan ─ check ─ approve ─ render ─ video ─┐ footage
      └──── analyze ─ notes ─┐                                 │
idea, article, script ───────┴─ storyboard ─ check ─ render ───┴─ videos + report
```
