---
name: video-maker-background-music
description: Add, choose or turn off background music (calm, warm, modern or inspirational piano with a soft breeze) and sound effects for a video. Use when asked for background music, a music bed, sound effects, or to change or remove them.
---

Music is optional. Narration clarity comes first: when in doubt, make it quieter or leave it out.

## The library

`~/Documents/video-maker/music/` holds the tracks and `catalog.json`. It is never in this repository.

1. `node scripts/video.mjs music` composes the four built-in tracks and lists the library: `sound-01` calm, `sound-02` warm, `sound-03` modern, `sound-04` inspirational. They are computed by `scripts/make-music.mjs` from sine waves and noise, so they are original. It keeps files that exist; `--replace` makes the built-in ones again.
2. Own tracks go in the same folder, with an entry in `catalog.json`:

```json
{ "id": "rain-piano", "file": "rain-piano.wav", "title": "Rain piano", "source": "where it came from", "license": "what allows using it", "loop": false, "mood": "calm" }
```

Only original music, or music whose license covers the use. `source` and `license` are required; never guess them. `mood` (and `bpm`) are optional. `loop: true` means the file already joins up with itself; otherwise its end is crossfaded into its beginning (the track must be at least 6 s).

Style: gentle slow piano, a subtle forest or breeze bed. No vocals, strong percussion, animal calls or loud wind.

## Per video

In `<name>-edit.json`:

```json
"music": { "track": "sound-01", "below": 16 }
```

Leave `music` out, or set it to `null`, for none. `below` is how many LU the music sits under the -14 LUFS narration (10 to 30). It is lowered further while someone speaks, fades in and out, and repeats to the video's length. It applies to both formats and to every language version.

Then `check`, and the person approves as usual: the track and its file are part of the approval. Let them listen to the track before choosing it. After `render`, ask them to listen to a passage with speech; raise `below` if a word is hard to follow.

## Studio videos

In the storyboard, `"music": { "track": "calm", "below": 18 }`. `track` is an id or a mood; a mood takes the first track that has it. Nothing is drawn again when the music changes.

| The story | Mood |
|---|---|
| explains something step by step | `calm` |
| tells a personal experience | `warm` |
| shows a tool, a product or speed | `modern` |
| tells of an achievement, or encourages | `inspirational` |

Sound effects are placed by the picture: a key for typed letters, a soft pop when something appears, a chime when the first number lands, a short sweep between scenes. `"sfx": false` turns them off. To change one, edit `EFFECTS` in `scripts/sound.mjs`; to change when it plays, `cues` in `studio/time.js`. Keep them rare and far quieter than the voice.
