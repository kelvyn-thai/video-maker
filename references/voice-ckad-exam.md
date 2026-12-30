# Voice source: How I Passed CKAD with a 96% Score

Written by Kelvyn and added at his request on 2026-12-30. It is a voice and fact source for `skills/video-maker-generate-video-script.md`, not a reference video. The text below is his. Only Markdown headings, code fences and spacing were added. It is a written script, not a recording transcript.

Mock exam project: <https://github.com/kelvyn-thai/ckad-mock-exam>

The demo commands and setup details below may be out of date. Check them against the project's README before recording.

---

## Introduction

Hi everyone!

I recently passed my CKAD exam with a score of 96% (ninety-six percent), and surprisingly, I finished all the questions with around 30 (thirty) minutes left.

Today, I want to share two things that helped me achieve that result.

First, how I managed my time and organized my workspace during the exam.

Second, how you can easily set up your own CKAD mock exam environment for practice.

Alright, let's get started!

## Part I — Exam Strategy

### 1. Organize your terminal workspace

During the exam, I opened three terminals.

Why three? Well, each terminal had a different purpose.

* Terminal 1 (one): My main workspace for implementing tasks.
* Terminal 2 (two): Looking up resource specifications using `kubectl explain`, checking commands, and testing expressions.
* Terminal 3 (three): My scratchpad for preparing commands, shortcuts, YAML manifests, and managing my task list.

For example, instead of repeatedly typing long Kubernetes commands, I prepared a small script with some useful aliases.

[Demo: Terminal 3]

```
cat > scripts <<'EOF'
alias k='kubectl'
alias kn='kubectl config set-context --current -n'
EOF

source scripts
```

Pretty simple, right? But when you have to switch between namespaces many times, these little things save time.

### 2. Don't rush into the first question

This is probably my most important tip.

When the exam started, I didn't immediately try to solve the first question.

Instead, I spent around 10–15 (ten to fifteen) minutes reading through all the questions carefully.

Wait, 15 (fifteen) minutes just to read the questions? Are you kidding me?

No, I'm serious!

Sometimes, if you want to go faster, you need to slow down first.

Take a breath. Don't rush.

Remember, we need 66% (sixty-six percent) to pass CKAD. We don't necessarily need to solve every question.

So my strategy was quite simple. I grouped the questions into three difficulty levels.

[Demo: Terminal 3 — `vi exam`]

```
Easy:   1, 3, 4, 7
Medium: 2, 5, 6
Hard:   8, 9, ...
```

I completed the questions I was confident about first and verified my solutions carefully.

And again, don't rush when verifying your solutions. You might overlook some small requirements.

For example, a task might ask you to configure resource requests with 250m (two hundred and fifty millicores) of CPU and 64Mi (sixty-four mebibytes) of memory.

But then there's another small requirement asking you to set the limits to twice the requested resources.

It's easy to miss something like that when you're rushing.

Finally, I used the remaining time to tackle the more difficult questions.

## Part II — Set Up Your Own CKAD Mock Exam

Now, let me show you how I prepared for the exam.

I've created a CKAD mock exam project that you can run on a single Kubernetes node.

The setup is quite straightforward. You don't even need to configure everything manually.

### Step 1 (one) — Setup

[Demo: Open the GitHub repository]

Simply navigate to my GitHub repository, copy the setup prompt, and paste it into Claude Code.

Let Claude handle the setup while you enjoy your coffee.

Alright, our environment is ready. Let's see how it works.

### Step 2 (two) — Read and organize the questions

[Demo: Display the mock exam questions]

```
cat exam
```

Here are our exam tasks.

Just like the strategy I mentioned earlier, spend the first 10–15 (ten to fifteen) minutes reading, understanding, and grouping the questions by difficulty.

Don't just practice Kubernetes commands. Practice how you would actually approach the real exam.

### Step 3 (three) — Start implementing

First, let's initialize our practice environment.

```
bash setup.sh
```

Now, I'll pick an easy question and start implementing it using the three-terminal workflow.

[Demo: Implement task-01 (task zero one)]

### Step 4 (four) — Verify and repeat

Once you've finished a task, you can verify your solution.

[Demo: Verify a single task]

```
bash verify.sh task-01
```

You can also verify all the tasks at once.

```
bash verify.sh
```

And here's the part I really like.

If you're struggling with a particular task, you can simply reset it and try again.

```
bash reset.sh task-01
```

There's no need to rebuild your entire environment every time you want to practice.

Just reset, practice, verify, and repeat until you're comfortable.

## Closing

That's basically how I prepared for my CKAD exam.

Nothing particularly complicated — just a bit of organization, consistent practice, and a reasonable exam strategy.

I've shared my mock exam project on GitHub, and I hope it saves you some preparation time.

Good luck with your CKAD exam, and happy learning!
