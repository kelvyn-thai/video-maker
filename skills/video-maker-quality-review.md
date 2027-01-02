---
name: video-maker-quality-review
description: Review a finished video: measured checks, looking at real frames, and an honest score, followed by targeted fixes. Use after every studio render, and when asked to review or compare videos.
---

Keep two things apart: what was measured, and what you think. Never present the second as the first.

## 1. Measured

`render` writes `<id>-report.md`. For any other file: `node scripts/studio.mjs review <file in results/>`. It covers decoding, size, frame rate, length, black and frozen parts, sound, loudness, peaks, silence, captions, and how much of the speech whisper still understands over the music.

## 2. Look

Look at real frames of the finished file, not at the check sheets only. Take the first second, every scene change, the middle of every animation, and the end:

```sh
ffmpeg -ss 12.5 -i video.mp4 -frames:v 1 frame.jpg
ffmpeg -i video.mp4 -vf "fps=1,scale=270:-2,tile=10x6" -frames:v 1 overview.jpg
```

- Can you read everything at the size of a phone? Is the most important thing the largest?
- Does each thing appear when it is said? Does anything still move when the scene ends?
- Is text cut off, crowded, or under the platform's buttons?
- Are Vietnamese marks complete? Do all scenes look like one video?
- Is anything private visible: names, paths, addresses, ids, tabs, notifications?

## 3. Read

Read the captions file as the script. Check every claim against its source and every command against its documentation. Look for a promise the video does not keep, and for sentences that say the same thing twice.

## 4. Score

Give 1 to 5, each with a reason that names a time or a scene: hook, story, design, animation, technical accuracy, readability, fit for the platform. Use 5 only when you would change nothing. Voice, music and sound effects need ears: leave them to the person, and give only the measurements.

Save them as `<id>-judgment.json`, so that the next report shows them. A score counts only for the exact file it was given to:

```json
[{ "topic": "hook", "score": 4, "why": "the result is on screen after 0.6 s", "by": "Claude, from frames", "file": "my-video.vi-tiktok.mp4", "sha256": "..." }]
```

Never invent numbers about views, retention or engagement.

## 5. Fix

| Problem | Change | Redrawn |
|---|---|---|
| wrong or unclear sentence | `say`, or the pronunciation list | that scene |
| too small, crowded or cut off | fewer items or shorter text, then the component | that scene, or all |
| wrong moment | `on` | that scene |
| music too loud | raise `below` | nothing |
| weak hook or story | the storyboard | the changed scenes |

Fix the most serious problems first, render, and review again. Stop after three rounds and report what is left.
