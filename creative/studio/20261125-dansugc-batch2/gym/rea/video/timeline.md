---
videomd: 1
part: timeline
shots: 2
tokens: 220
---

# Timeline

One shot per line: `#<n> start-end (s) | key value | …`. A key ending in `~` is the tools' inference; keys without it are visible on screen or measured directly.
`story` job in the story and the point · `seen` what is on screen · `act` acting (emotion, strength, face) · `camera` camera move · `overlay` overlays · `made~` how it was made (inferred) · `material~` where the material came from (inferred) · `remake` remake route · `flag` needs a second look
Full detail for a shot is in `video/shots/<n>.md` (e.g. `video/shots/07.md`).

```videomd-timeline
#01 0.0-3.7 | camera smooth move | made~ live action 98% | material~ the user's real material: live footage | remake reshoot · S1
#02 3.7-5.0 | camera smooth move | transition slide 0.5s | made~ live action 98% | material~ the user's real material: live footage | remake reshoot · S1
```
