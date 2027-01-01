# CKAD benchmark

The first real recording that went through the project: a 6:42 talk about passing the CKAD exam. Measured on 1 January 2027 on an Apple M2 with 16 GB of memory.

## The original

| Measure | Value |
|---|---|
| Length | 402 s, 2878x1634 |
| Loudness | -30.2 LUFS, peak -8.6 dBTP |
| Pace | 95 words a minute |
| Still picture | 96% of the time, up to 37 s at once |
| Filler words found | 10 |
| Private on screen | certificate ID, computer and user name, home folder |

The content was good: a clear strategy, real commands and an honest story. The picture hardly moved, and the sound was about 16 dB too quiet.

## The new videos

Drawn by the studio from a storyboard. Every claim names its source: a part of the recording, or a page of the public mock exam repository. They contain no frame of the recording. Terminal scenes are labeled as illustrations.

| Video | Length | Loudness | Longest still part | Speech recognised over the music |
|---|---|---|---|---|
| Short, Vietnamese, 9:16 | 87 s | -14.1 LUFS | under 4 s | 97% of the letters |
| Short, English, 9:16 | 89 s | -14.1 LUFS | under 4 s | 100% |
| Long, Vietnamese, 16:9 | 276 s | -14.1 LUFS | under 4 s | 97% |
| Long, English, 16:9 | 298 s | -14.0 LUFS | under 4 s | 100% |

The narration is a synthetic voice (MagpieTTS, preset "John"), not the speaker's own.

## The enhanced original

The same recording can also be kept and tidied with the editor: 23 pauses shortened (402 s to 382 s), six zooms, four step headers, corrected captions and hidden private areas. It is rendered only after a person approves it.

Looking at frames was not enough to find everything private. The certificate ID appeared for one moment in a place that no hidden area covered. Searching sampled frames of a covered copy with text recognition found it. That search is not part of the tool yet.

## Time to render

| Video | Profile | Time | Per second of video |
|---|---|---|---|
| 47 s, 9:16 | preview | 67 s | 1.4 |
| 87 s, 9:16 | production | 131 s | 1.5 |
| 89 s, 9:16 | production | 122 s | 1.4 |
| 276 s, 16:9 | production | 310 s | 1.1 |
| 298 s, 16:9 | production | 316 s | 1.1 |

Other programs ran at the same time, so these are rough. Narration is extra and was not timed from an empty cache. Finished sentences and scenes are kept, so a later change draws only the scenes it touches.

## Not measured

How natural the voice sounds, whether the music suits the story, whether the pictures are beautiful, and whether people keep watching. A person has to judge these.
