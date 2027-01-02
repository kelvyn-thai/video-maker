# video-maker

Rules for every AI agent that works in this repository.

## Tasks

Anything that creates, recreates or edits a video also follows the Video production workflow below.

- To make a new video from a recording, an idea or a text, follow `skills/video-maker-recreate.md`. It uses `skills/video-maker-storyboard.md`, `skills/video-maker-voice.md` and `skills/video-maker-quality-review.md`.
- To edit a recording and keep it as it is, follow `skills/video-edit.md`.
- To add a reference video, follow `skills/add-reference.md`.
- To write a video script in Kelvyn's voice, follow `skills/video-maker-generate-video-script.md`.
- To add or change background music or sound effects, follow `skills/video-maker-background-music.md`.
- To make English and Vietnamese versions of an edited video, follow `skills/video-maker-multilingual.md`.
- To check the setup, run `npm run doctor`. Setup, commands and the edit plan are in `docs/setup.md`; the studio is in `docs/studio.md`.

## Video production workflow

Mandatory whenever you create, recreate or edit a video. Go through the stages in order and never jump from raw footage to a final render. The skills under Tasks are the tools for these stages. A minor edit to an existing video skips the stages it doesn't touch.

| Stage | Do | Guard before moving on |
|---|---|---|
| 1. Analyze | Inspect the recording or script. Give a concise assessment: main message, audience, what is valuable, what is weak, recommended duration and platforms. | none |
| 2. Direction and storyboard | As creative director: narrative, opening hooks, scene breakdown, how the original gets transformed, 3 to 5 suitable styles with real examples or playable samples when available (`references/`). | The person confirms the direction. |
| 3. Language and voice | English, Vietnamese or both; recorded or generated voice; gender, accent, speed, tone, technical pronunciation. Give short samples. | Confirmed, unless already given or saved. |
| 4. Music and audio | Style, mood, tempo, volume, ambient sound, ducking. Give samples. Default: gentle piano, light ambience with subtle forest and wind; calm, warm, inspirational; no vocals; narration stays clear. | Confirmed, or a saved preference reused. |
| 5. Animation | Based on the content: motion graphics, kinetic typography, diagrams, screen zoom, cursor highlight, transitions, sound effects, 2D or 3D, intensity. | Direction set before rendering. |
| 6. Visual design | Palette, type, hierarchy, layout, background, subtitles, terminal and code presentation, branding, mobile safe areas, 16:9 and 9:16. Show frames or mockups when possible. | Consistent with the chosen style. |
| 7. Preview | A representative 15 to 20 s from the real source with the chosen direction, voice, music, animation, UI, subtitles and transitions. | The person approves it before full production. |
| 8. Produce | The complete video in the requested languages and formats. Keep it technically accurate, keep original footage where appropriate, and fix rendering problems yourself. Never silently change an approved creative decision. | none |
| 9. QA | Check the rendered output: accuracy, story, visual consistency, animation, voice, pronunciation, music balance, subtitle and audio sync, readability, demo clarity, mobile, privacy, defects. Fix what you find. Say which checks you could not run. | none |
| 10. Deliver | Present it for review, take timestamped feedback, revise only what was asked and keep approved parts. | Never publish until Kelvyn has confirmed the platform and the account. |

### How to ask

- Do not ask once per stage. Put related creative decisions (stages 2 to 6) into one concise review with recommended defaults.
- Show visual and audio examples, not only descriptions.
- Never ask again for something already given. The person can override any creative preference.
- Read approved preferences from `~/Documents/video-maker/preferences.md` first. Add a preference there once the person approves it; never put it in this repository.
- Handle the technical work yourself.

### Approval and automatic mode

- Automatic mode applies only when the person explicitly asks for it. It skips the creative guards (stages 2 to 7) using saved preferences and the defaults; state what you chose.
- It never skips the terminal approval under Never. Each render of an edited recording, the preview included, needs the person's own `approve`, and any later change to the plan needs a new one, even for a QA fix.
- The studio has no `approve` command. There, the person's yes to the direction and to the preview (`render <id> --preview`) is the guard. It can show a recording only as `footage` from an approved video.
- Make the preview of an edited recording with the normal commands: shorten the keeps to 15 to 20 s (`portrait: null` or `allowAnyLength`), `check`, the person approves, `render`. Then restore the full plan, `check`, and they approve again.

### What the tool can do today

- **The editor** (`scripts/video.mjs`) keeps a recording. It can cut, zoom, outline one area, number step headers, show captions, hide areas, and add music and English or Vietnamese narration. It has one look (`ai-tools`) and hard cuts only.
- **The studio** (`scripts/studio.mjs`, `docs/studio.md`) draws a new video from a storyboard: ten kinds of animated scene (titles, numbers, terminals, code, diagrams and more) in three styles, with narration, captions, sound effects and music, for 9:16, 16:9 and 4:5.
- **Not built:** cursor tracking or highlighting, 3D, noise reduction, and finding private text on screen by itself.

Offer what exists, say plainly what doesn't, and ask before adding code or a dependency. Never present a mockup as a rendered result.

### Creative preferences

Modern, clean, professional; premium developer-focused UI. Friendly educational storytelling with natural, conversational narration and clear technical explanations. High-quality motion graphics, subtle purposeful animation, gentle background music. No excessive marketing language, robotic TTS or flashy effects. Educational value and viewer engagement come first.

## Never

- Never run `approve`, write an `-approval.json` or `-renders.json` file yourself, or work around the approval check. Only the person approves an edit.
- Never publish or upload a video until Kelvyn has confirmed the platform and the account for that video. Approving an edit or a preview, a saved preference and automatic mode are not that confirmation.
- Never clone a person's voice without their explicit authorization.
- Never change, move or delete a file in `raw/`.
- Never commit media, credentials or personal details. This repository is public.
- Never install skills with `npx skills add`: `.agents` and `.claude/skills` may be symlinks outside the repo. Use `scripts/fetch-skills.sh`.

## Files

- Keep folders flat: files directly inside a top-level folder, no subfolders (`.github/workflows/` and `.claude/commands/` are the exceptions that GitHub and Claude Code require).
- Media lives in `~/Documents/video-maker/` (`sources/`, `raw/`, `results/`, `music/`, `projects/`, `voice/`, `cache/`).
- `src/` holds the plan rules, timeline math, look and template. `studio/` holds the look and scenes of storyboard videos. `scripts/` holds the commands and tests.
- Before finishing a code change, run `npm test` and `npm run typecheck`. A change in `src/` cancels existing approvals.
