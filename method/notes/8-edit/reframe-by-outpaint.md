---
id: reframe-by-outpaint
title: Turn a finished 16:9 into 9:16 by extending top and bottom only
stage: 8-edit
kind: recipe
applies: video
status: single-source
sources: S08
links: read-the-source-video, route-cloudflare-today
---
**Starting point.** Use `templates/10-reframe.md`. Fit the whole picture to the output width, centred, and generate only two equal bands above and below. Band height = (output height minus output width times 9/16) divided by 2: for 1080 by 1920 about 656 px each; for 1080 square about 236 px. The bands carry environment only (no new people, hands, text, duplicates), keep lens perspective, carry every camera move, and change on the same frame as each cut. Pass the source audio through; generate none.

**Watch.** If the tool still crops or moves the picture, its fit setting overrides the prompt; replace the audio in the edit as a fallback. Our video model takes 9:16 natively, so prefer to make vertical from the start.
