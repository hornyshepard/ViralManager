# Templates

Copy into the job folder (`creative/trend-jacks/<date>-<brand>/`) and fill. Every `[slot]` gets a fact the brand
confirmed or stays empty and goes on the open-facts list.

## A. Trend card (one per candidate trend)

```
# Trend: [the name people use]
Source links: [2-5 links: the original + the biggest rounds]   Seen: [date first seen] → [date of the newest round]
Kind: challenge | game/quiz/illusion | visual template | sound | meme line | filter/platform feature | creator format | culture/news moment | seasonal
Proof it is a trend: [views vs that creator's median, number of rounds, the sound's use count, comments naming it]
Lifecycle: rising | peak | saturated | evergreen (a format that comes back)   Brands already on it: [who, how]

Recognition marks (keep 1:1): [on-screen text verbatim, layout, UI, sound, camera, props, hashtag]
The itch (why people watch): [test yourself / random pick / wait for it / tribal debate / nostalgia / self-recognition / schadenfreude / what happens next]
Second by second of the best round: [0-1 s question, when answered, escalations, end]
Slots (what changes from round to round): [prize | winner | loser/victim | answer | the find | behind the door | transformation result | next list item | topic]
Sound: [song or original; essential / helps / none; licensed in-app?]
Comment pattern on the originals: [what people do: answer, vote, tag, keep score]
```

## B. Fit test (score each 0, 1 or 2; go at 9+ of 14, and never with a 0 on rights or veto)

| # | Check | 0 | 1 | 2 |
|---|---|---|---|---|
| 1 | Bridge inside the mechanic | brand only after the round | brand in a weak slot (last item, template subject) | product/offer IS the prize, winner, fate, answer, victim or the motion's reveal |
| 2 | Recognition survives | the shell had to change | most marks kept | every mark kept 1:1 |
| 3 | Question visible in 0-1 s | needs sound or explanation | readable by 2 s | readable in frame 0 muted |
| 4 | Payoff speed | first payoff after 10 s with nothing new | escalates every 5-10 s | pays by 3 s or escalates every 2-5 s |
| 5 | Works muted | no | partly | fully (text/labels/visual carry it) |
| 6 | Rights | uses others' footage or unlicensed master | unclear | we shoot it ourselves; licensed or own sound; format credited if borrowed |
| 7 | Brand fit and the team's vetoes | breaks a veto or a brand rule | needs a change to fit | fits as is (voice, persona, no stunts that hurt people) |

Bonuses (note, do not score): crosses into a bigger neighbouring niche; a cheap one-word comment action exists;
the offer ladder has news to carry; reuses the brand's existing tail footage.

`python3 scripts/tj.py score 2 2 2 1 2 2 2` prints the total and the verdict.

## C. Jack brief (one per chosen trend; 3-5 variants)

```
# Jack: [trend] × [brand]   Code: [ad-ladder code, e.g. R0 · I.. · F.. · V.. · K0]   Goal: reach | follows | sale | comments
Bridge: [one of the inside bridges] — "remove the brand and the round loses its ending because ..."
Tell to hide or rotate: [face / hand / avatar / location the audience already knows]

| t | Picture | On-screen text (verbatim, native font) | Sound | Role |
|---|---|---|---|---|
| 0.0-1.0 | [the shell, readable muted] | [trend text] | [song A / silence] | hook: the question |
| 1-3 | ... | ... | ... | escalation / first payoff |
| ... | [the reveal frame, inside the motion] | | [dip before, drop on the first product frame] | payoff |
| last 2 s | [product tail, reused shoot] | [offer of the current rung] | [beat-cut] | CTA |

Caption: [trend name + #trendhashtag + one CTA line]   Comment action: [one word / pick a side / none on purpose]
Variants (change ONE component each, for trial reels): v1 [hook text], v2 [bridge], v3 [sound], v4 [length], v5 [tell]
Rights: [what we shoot, which sound, who is credited]
Cost: [free shoot | AI production estimate, waits for a yes]
Open facts: [prices, dates, claims to confirm]
```

## D. Read-out (after 48 h and after 7 days)

```
Post: [link]  Views x account median: [..]  Like/view vs median: [..]  Comment/view vs median: [..]  Link clicks/orders: [..]
Comments read: [n]  Themes: [trend recognition / riffs / keyword / product questions / spotted the tell / complaints]
Verdict: winner (repost in ~30 days, change 1-2 components) | keep the bridge, change the trend | drop
What we learned (one line, becomes a precedent):
```
