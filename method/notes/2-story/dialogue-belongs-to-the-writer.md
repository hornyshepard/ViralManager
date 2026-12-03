---
id: dialogue-belongs-to-the-writer
title: Spoken lines are fixed text; the model must not improvise them
stage: 2-story
kind: principle
applies: video, realistic
status: converged
sources: S10, S08, S11, S14
links: canonical-lines, dialogue-notation, line-length-math, failure-prompt-read-aloud, failure-mispronounced-name
---
**Starting point.** Write the lines yourself. In the prompt, quote them once and tell the model to say nothing else.

**Example.** "Each line spoken exactly once. No added words, interjections, laughter or humming."

**Why.** Left alone, the model adds filler, repeats lines and drifts off genre. Brand names and digits are its least reliable words, so keep them out of speech and add them as text in post.

**Watch.** Write the lines before the shots. The line length decides the shot length ([[line-length-math]]). With no lines in the prompt the model reads the prompt aloud ([[failure-prompt-read-aloud]]), and hard names come out wrong ([[failure-mispronounced-name]]).
