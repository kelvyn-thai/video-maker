# video-maker

- To edit a recording, follow `skills/video-edit.md`.
- To add a reference video, follow `skills/add-reference.md`.
- Keep folders flat: files directly inside a top-level folder, no subfolders.
- Never commit anything from `sources/`, `raw/` or `results/`. This repository is public.
- Do not install skills with `npx skills add`: `.agents` and `.claude/skills` may be symlinks outside the repo. Use `scripts/fetch-skills.sh`.
