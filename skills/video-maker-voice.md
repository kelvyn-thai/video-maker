---
name: video-maker-voice
description: Choose, test and correct the narration voice of a video, in English or Vietnamese, including pronunciation of technical names and the person's own recordings. Use when a voice sounds wrong or robotic, when a name is mispronounced, or when asked for another voice.
---

Providers, costs and licenses: `docs/studio.md`.

## Choose

1. Ask whether the person wants to read it themselves. It is the most natural option, and the only one here with a Southern Vietnamese accent. `"provider": "recorded"`; `check` prints the sentences to read.
2. Otherwise `magpie` with `John`. `Jason` and `Leo` are the other male voices.
3. Anything paid only after the person said yes to the price that `estimateCost` gives.

Never clone a voice, and never use a voice whose speaker did not agree.

To compare voices, give the same three sentences to each: one with a number, one with a command, one question. Let the person listen. You cannot judge by ear, so say that.

## Correct

After `check`, look for `Listen to this ... sentence`, and read the `.json` file beside each sentence in `cache/`: `text` is what was sent, `heard` is what whisper understood, `off` is the share of letters that differ.

| `heard` shows | Do this |
|---|---|
| a wrong technical name | add `written = spoken` to `languages/say-<lang>.txt`, spelled the way that language reads it. Test two or three spellings in the same sentence and keep the one with the lowest `off` |
| the right name in another spelling | nothing. Whisper writes "QB Control" for a good "kube control" |
| extra words at the end, or missing words | shorten the sentence, or split it at a comma |
| a wrong number | write it in words in the storyboard |

Short sentences of one or two words come out badly. Join them to a neighbour.

`speed` from 0.8 to 1.3 changes the pace without speaking again. Longer pauses: end the sentence, or add `hold` to the scene.
