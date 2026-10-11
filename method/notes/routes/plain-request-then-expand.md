---
id: plain-request-then-expand
title: Ask a chat model for the prompt in plain words, with the images attached
stage: routes
kind: recipe
applies: all
status: converged
sources: S09, S01, S03, S04
links: character-sheet-design, relight-the-subject, edit-by-numbered-changes
---
**Starting point.** Tell the chat model what you want in a few plain sentences and attach the images; it returns a long, structured prompt. Use `templates/16-requests-to-claude.md`. The request names the model it is for, the exact references and what each controls, the counts, the lines, and any thing to avoid. For scenes add "relight the person to match the place". Ask for several scene prompts at once.

**Example.** "Write a three-panel character-sheet prompt for a 22-year-old woman with a ginger bun and narrow oval glasses; crop the outfit panels from the neck down; plain grey background, soft even light, empty hands."

**Why.** You steer; the model writes the detail. A mid-sized model is enough for this.

**Watch.** Read the draft. If a correction is needed, say only that and keep everything else the same.
