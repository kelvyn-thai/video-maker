# Tools considered for the studio

Read on 1 January 2027, from source code, official documentation and registries. No code of the five repositories was run, and none of it was copied.

## The five repositories

| Repository | Commit | License | Decision |
|---|---|---|---|
| [kurbaitaev/ghost-editor](https://github.com/kurbaitaev/ghost-editor) | `d686153` | MIT | **REUSE_PATTERN** |
| [lemomo-ai/lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar) | `439b98a` | code MIT, style texts CC BY-NC 4.0, films CC BY 4.0 | **REUSE_PATTERN** |
| [yihui-dev/awesome-opus5-5-videos](https://github.com/yihui-dev/awesome-opus5-5-videos) | `100c705` | MIT for the list only; prompts belong to their authors | **REFERENCE_ONLY** |
| [storytold/effectcraft](https://github.com/storytold/effectcraft) | `6ce4ce8` | MIT or Apache-2.0 | **ADAPTER**, deferred |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) | npm 0.185.0 | MIT | **DIRECT_INTEGRATION**, deferred |

### ghost-editor

An agent skill that edits talking-head recordings into vertical shorts. Its own description says "Not for landscape screen recordings": a landscape picture is cropped at the center, which keeps 32% of its width. Its pause cutter listens only, so it would cut a demonstration that runs without speech. Ours also needs a still picture. Its text matching breaks Vietnamese, because it compares the first four letters.

Taken as ideas, written again here: one file that describes the whole video, a measured report after every render, a limited number of correction rounds, and looking for sentences that start twice. Filler words are not removed by any code there; the agent does it.

### lemo-opuscar

99 film styles, each as a written rule book with a demo. Every frame depends only on the time, and each spoken line is transcribed and compared with the script. Both ideas are used here. The style texts are non-commercial, so they were not copied: our three styles are data, written from scratch.

### awesome-opus5-5-videos

703 prompts and no code. None is about Kubernetes, DevOps or CI/CD. The authors did not license their prompts, and an open issue lists five that are risky to give to an agent. What the best ones share went into our storyboard skill: a one-line concept, a list of what to avoid, exact words per scene, and still frames before the full render.

### effectcraft

A motion graphics program in Rust with a command line that really works without a window: layers, keyframes, text animation, cameras and export all run in the process. Screenshots and everything starting with `ui_` need the running application. Commands that only make sense in the application succeed silently without it, so an adapter must treat such an answer as a failure. It is three months old, calls itself alpha, and releases every one to three weeks.

It is not needed yet, because Remotion draws every scene we use. If it is added: `brew install effectcraft-cli`, accept one tested version, render a template to a transparent clip, and show it as footage. Every such scene needs a Remotion version first, as the fallback.

### three.js

Works with Remotion through `@remotion/three` and React Three Fiber, and is deterministic when movement depends on the frame number. It costs about 37 MB of packages and a WebGL renderer. None of the scenes in the CKAD videos is clearer in 3D: a request path, hosts and a cluster are flat diagrams. Add it when a subject has real depth, such as layers of an image or replicas on nodes over time.

## Comparison

| | Runs unattended | Local and free | Apple Silicon | Vietnamese | Maturity | Cost to add |
|---|---|---|---|---|---|---|
| Remotion + FFmpeg (in use) | yes | yes, free for up to 3 people | yes | yes | stable | none |
| ghost-editor | needs an agent | optional Gemini key | yes | no | three months, one author | its own renderer |
| lemo-opuscar | yes | yes | yes | not stated | stable, one team | Python and Playwright |
| effectcraft | yes, command line | yes | yes, encodes on the CPU | fonts only | alpha | one binary |
| three.js | yes | yes | yes | through fonts | stable | 37 MB |

## Alternatives

| Tool | Decision | Reason |
|---|---|---|
| Motion Canvas | no | a second renderer beside Remotion, with nothing we miss |
| GSAP | no | Remotion's own easing covers it, and a timeline with its own clock works against frame-based drawing |
| Lottie | when one asset needs it | supported by Remotion |
| SVG | yes | all icons, rings and diagrams |
| WhisperX, MLX whisper | no | whisper.cpp already runs on the graphics chip; exact word times matter less when narration is spoken sentence by sentence |
| Google Fonts at run time | no | needs a network; fonts come from npm |

## Voices

Southern Vietnamese, male, free, and with clear rights to the voice: no product has all four.

| Option | Decision | Reason |
|---|---|---|
| [MagpieTTS](https://huggingface.co/nvidia/magpie_tts_multilingual_357m) 357M | **default** | local, commercial use allowed, consent stated by NVIDIA, both languages. No Southern accent |
| Your own recording | **supported** | the most personal option, and no rights question |
| Azure Speech | optional, not tried | $15 per million characters (neural), $22 (HD). Has a Vietnamese male voice |
| [VieNeu-TTS](https://github.com/pnnbao97/VieNeu-TTS) | **rejected** | has Southern male voices, but its owner wrote that the speakers gave [no separate written consent](https://github.com/pnnbao97/VieNeu-TTS/issues/222) |
| Kokoro-82M | not needed | good English (`am_michael`), no Vietnamese |
| ElevenLabs | not added | $40 to $80 per million characters through the API |
| Google Cloud | not added | $4 to $30 per million characters, `vi-VN-Neural2-D` |
| FPT.AI, Viettel AI | not added | no documented Southern male voice at FPT.AI; Viettel gives prices on request |
| OpenAI | rejected | its speech models shut down on 6 January 2027 |

Prices were read on the providers' pages on 1 January 2027. At $15 per million characters, the long CKAD video costs about 5 cents per language.

## Licenses in use

Remotion is free for individuals and companies of up to three people, and needs a paid license above that. Be Vietnam Pro and JetBrains Mono: SIL Open Font License 1.1. MagpieTTS weights: NVIDIA Open Model License; NeMo-Speech.cpp: Apache-2.0. FFmpeg (`ffmpeg-full`): GPL-3.0, used as a separate program. Music and effects are made by this repository.
