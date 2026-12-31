---
name: video-maker-background-music
description: Add, choose or turn off calm background music (slow piano, soft forest breeze) for a video. Use when asked for background music, a music bed, or to change or remove it.
---

Music is optional. Narration clarity comes first: when in doubt, make it quieter or leave it out.

## The library

`~/Documents/video-maker/music/` holds the tracks and `catalog.json`. It is never in this repository.

1. `node scripts/video.mjs music` composes the two built-in tracks (`sound-01`, `sound-02`) and lists the library. They are computed by `scripts/make-music.mjs` from sine waves and noise, so they are original. It keeps files that exist; `--replace` makes the built-in ones again.
2. Own tracks go in the same folder, with an entry in `catalog.json`:

```json
{ "id": "sound-03", "file": "sound-03.wav", "title": "Rain piano", "source": "where it came from", "license": "what allows using it", "loop": false }
```

Only original music, or music whose license covers the use. `source` and `license` are required; never guess them. `loop: true` means the file already joins up with itself; otherwise its end is crossfaded into its beginning (the track must be at least 6 s).

Style: gentle slow piano, a subtle forest or breeze bed. No vocals, strong percussion, animal calls or loud wind.

## Per video

In `<name>-edit.json`:

```json
"music": { "track": "sound-01", "below": 16 }
```

Leave `music` out, or set it to `null`, for none. `below` is how many LU the music sits under the -14 LUFS narration (10 to 30). It is lowered further while someone speaks, fades in and out, and repeats to the video's length. It applies to both formats and to every language version.

Then `check`, and the person approves as usual: the track and its file are part of the approval. Let them listen to the track before choosing it. After `render`, ask them to listen to a passage with speech; raise `below` if a word is hard to follow.
