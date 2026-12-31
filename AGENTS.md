# video-maker

Rules for every AI agent that works in this repository.

## Tasks

- To edit a recording, follow `skills/video-edit.md`.
- To add a reference video, follow `skills/add-reference.md`.
- To write a video script in Kelvyn's voice, follow `skills/video-maker-generate-video-script.md`.
- To add or change background music, follow `skills/video-maker-background-music.md`.
- To make English and Vietnamese versions of an edited video, follow `skills/video-maker-multilingual.md`.
- To check the setup, run `npm run doctor`. Setup, commands and the edit plan are in `docs/setup.md`.

## Never

- Never run `approve`, write an `-approval.json` file or work around the approval check. Only the person approves an edit.
- Never publish or upload a video.
- Never clone a person's voice without their explicit authorization.
- Never change, move or delete a file in `raw/`.
- Never commit media, credentials or personal details. This repository is public.
- Never install skills with `npx skills add`: `.agents` and `.claude/skills` may be symlinks outside the repo. Use `scripts/fetch-skills.sh`.

## Files

- Keep folders flat: files directly inside a top-level folder, no subfolders (`.github/workflows/` is the exception GitHub requires).
- Media lives in `~/Documents/video-maker/` (`sources/`, `raw/`, `results/`, `music/`).
- `src/` holds the plan rules, timeline math, look and template. `scripts/` holds the commands and tests.
- Before finishing a code change, run `npm test` and `npm run typecheck`. A change in `src/` cancels existing approvals.
