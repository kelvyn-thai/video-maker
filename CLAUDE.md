# video-maker

- To edit a recording, follow `skills/video-edit.md`.
- Never run `approve`, write an `-approval.json` file or work around the approval check. Only the person approves an edit.
- To add a reference video, follow `skills/add-reference.md`.
- Keep folders flat: files directly inside a top-level folder, no subfolders.
- Media lives in `~/Documents/video-maker/` (`sources/`, `raw/`, `results/`), never in this public repository.
- Do not install skills with `npx skills add`: `.agents` and `.claude/skills` may be symlinks outside the repo. Use `scripts/fetch-skills.sh`.
