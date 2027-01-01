# video-maker

Rules for every AI agent that works in this repository.

## Tasks

- To make a new video from a recording, an idea or a text, follow `skills/video-maker-recreate.md`. It uses `skills/video-maker-storyboard.md`, `skills/video-maker-voice.md` and `skills/video-maker-quality-review.md`.
- To edit a recording and keep it as it is, follow `skills/video-edit.md`.
- To add a reference video, follow `skills/add-reference.md`.
- To write a video script in Kelvyn's voice, follow `skills/video-maker-generate-video-script.md`.
- To add or change background music or sound effects, follow `skills/video-maker-background-music.md`.
- To make English and Vietnamese versions of an edited video, follow `skills/video-maker-multilingual.md`.
- To check the setup, run `npm run doctor`. Setup, commands and the edit plan are in `docs/setup.md`; the studio is in `docs/studio.md`.

## Never

- Never run `approve`, write an `-approval.json` file or work around the approval check. Only the person approves an edit.
- Never publish or upload a video.
- Never clone a person's voice without their explicit authorization.
- Never change, move or delete a file in `raw/`.
- Never commit media, credentials or personal details. This repository is public.
- Never install skills with `npx skills add`: `.agents` and `.claude/skills` may be symlinks outside the repo. Use `scripts/fetch-skills.sh`.

## Files

- Keep folders flat: files directly inside a top-level folder, no subfolders (`.github/workflows/` and `.claude/commands/` are the exceptions that GitHub and Claude Code require).
- Media lives in `~/Documents/video-maker/` (`sources/`, `raw/`, `results/`, `music/`, `projects/`, `voice/`, `cache/`).
- `src/` holds the plan rules, timeline math, look and template. `studio/` holds the look and scenes of storyboard videos. `scripts/` holds the commands and tests.
- Before finishing a code change, run `npm test` and `npm run typecheck`. A change in `src/` cancels existing approvals.
