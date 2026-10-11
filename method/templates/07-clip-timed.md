# T07. Timed multi-shot clip prompt

Use when there are several shots, people or places ([[timed-prompt-architecture]]). Keep to our limits: at most 12 s per request, at most four reference images. Run `node method/tools/check-prompt.mjs` before paying.

```
[Logline: duration, aspect, what happens, what the cut trick is.]
[Opening state, if the clip continues an earlier one.]

REFERENCES
Image 1: [name], take [face and clothes], ignore [backdrop].
Image 2: [place], geometry only; its camera angle is [or is not] the first shot's angle.

LOOK
[One paragraph: lens family, colour intent, per-place light.]

CHARACTERS
[Name]: [two or three traits]; speaks [how]; never [behaviour].

PROP RULE
[One phone only; screen faces the person; taps on the screen side.]

WHERE EVERYONE IS (fixed for the whole clip)
[From the opening wide: left ___, centre ___, right ___. Nobody changes seats.]

WHAT IS BEHIND EACH OF THEM
[Per place, one line per person.]

SHOTS
0.0-[a]s: [Camera position, lens, the move that runs the whole shot.] [Who is where in this frame.] BACKGROUND: [what is behind them from here]. [Beats with times.] [Line with start and end and delivery.] [Cut or transition on which frame.]
[a]-[b]s: ...

SOUND
[Music: none, or diegetic with on and off frames.] [Ambience per place, changing on the cut frames.]
Lines, each spoken exactly once and nothing else: [time] [Name] "[line]" ...
No added words, interjections, laughter or score.

KEEP CONSISTENT
- [8 to 14 one-line rules, from T02.]
```

**Checks before paying:** segments touch and sum to the length; every handle is declared and used; one canonical lines list; each shot has a background line; no "then"; fewer than 2,000 characters for one call.
