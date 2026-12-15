# `avatars.json`

The short form of a run, at `research/<brand>/culture-audience/<run>/avatars.json`. `scripts/build_page.py` checks it and
builds the page from it. Keys are English; the text values are what the page shows, so write them in plain Romanian
(quotes stay in their original language, with a translation in brackets). Image paths are relative to the run folder.
Every text value that is a guess starts with `[guess]`. Lists may be empty; keys should be there.

```json
{
  "title": "Avatarurile LARP",
  "date": "2026-11-30",
  "mode": "culture|brand|both",
  "why_scope": "one line: why this run, for which test (goes to the research stage when the run is the only direction)",
  "intro": "One paragraph: what was read, why, and what the page gives.",
  "summary": ["3-6 findings, one or two sentences each"],

  "segments": [{
    "id": "pilates", "name": "Pilates princess", "one_line": "who, where, why it is its own culture",
    "who": "people in a situation", "pain": "their words, a quote", "trigger": "the moment they act",
    "where": "channels and communities seen", "alternative": "what they do today instead (from direction 1)",
    "rests_on": ["p01", "r03"], "aimed_at_today": "yes|partly|no, with the ad",
    "code": {
      "uniform": "the uniform in one line",
      "words": [{"w": "grip socks", "meaning": "…", "speed": "fast|slow", "example": "short quote (p01)"}],
      "objects": [{"name": "Lucky Honey grip socks", "tier": "entry|mid|dream", "note": "$18, status and tool"}],
      "places": ["…"], "references": ["creators, shows, apps"], "sounds": ["…"],
      "humour": ["mechanism: example"], "cringe": ["…"], "sacred": ["…"], "self_mock": ["…"],
      "fast": ["seasonal: …"], "slow": ["structural: …"]
    },
    "relations": "how the avatars relate: overlap, rivalry, life stages",
    "files": {"notes": "research/<brand>/culture-audience/<run>/<segment>/notes.md", "profile": "…/profile.md"},
    "ai_note": "optional: shown first in the AI section, e.g. why a human co-creator comes before an AI avatar",
    "details": [{"text": "a small insider detail", "ev": "[image] p07 slide 2"}],
    "unknowns": ["what we do not know, and the cheapest check"]
  }],

  "posts": [{
    "n": "p01", "segment": "pilates", "platform": "tiktok|instagram", "url": "https://…",
    "handle": "@tinastylezzz", "followers": 12000, "one_line": "…",
    "build": "B", "title_frame": "starter pack", "stance": "earnest", "container": "carousel 6",
    "views": 120000, "likes": 9000, "comments": 120, "shares": 300, "saves": 2100,
    "images": ["pilates/raw/p01-slide-01.jpg"], "sound": "title · what it does",
    "codes": ["grip socks", "Bala bangles"], "quotes": [{"text": "Grip socks changed my lifeeee", "likes": 2}],
    "meta": "pilates/raw/p01.meta.json"
  }],

  "avatars": [{
    "id": "A", "segment": "pilates", "name": "The Grip-Sock Regular",
    "age": "22-32", "gender": "woman", "place": "big US city", "situation": "junior professional",
    "income": "comfortable in theory, buys the $18 socks", "voice": "under 15 words, a composite",
    "day": ["6:30 reformer class", "…"], "wardrobe": "…", "bag_phone": "…",
    "words": ["humbled", "…"], "jokes": ["germ panic", "…"], "stance": "…",
    "wants": "…", "fears": "…", "tension": "…",
    "save": "what and which post", "send": "what, to whom, which post", "comment": "what and where",
    "entry": "…", "dream": "…", "cringe": "…", "most_them": ["p01", "p07"],
    "evidence": [{"text": "Where is the first set from?", "post": "p07", "likes": 8, "src": "comment|on-screen|caption|audio|image"}],
    "draft": false,
    "confidence": "high|medium|low", "confidence_why": "two own-photo creators, sock debate"
  }],

  "ai_avatars": [{
    "id": "AI1", "segment": "pilates", "name": "Mara", "role": "one line",
    "rung": "regular|insider (newbie|elder allowed, rarely right)", "for": ["A", "D"], "gesture": "save|send|comment",
    "identity": "age look, presentation, place, job, backstory", "voice": "under 15 words",
    "look": {"face": "…", "hair": "…", "body": "…", "wardrobe": "…", "real_signs": "…", "accessories": "…"},
    "world": {"places": "…", "light": "…", "camera": "…", "palette": "…", "type": "…"},
    "words_use": [{"w": "humbled", "speed": "slow"}], "words_never": ["…"],
    "humour": "…", "stance": "…",
    "posts": [{"build": "A", "title_frame": "what's in my X bag", "title": "what's in my reformer bag", "gesture": "save", "echoes": "p01", "remix": false}],
    "cringe": ["…"], "risks": ["…"], "cast_fit": "Fred May: no, because …; Frank Mey: no, because …",
    "prompt_seed": "3-5 sentences in English, character.json style",
    "native_check": "…", "confidence": "high|medium|low", "confidence_why": "…"
  }],

  "humour": {
    "sources": [{"kind": "standup|pages|posts", "name": "5 specials (Afonso Padilha…)", "size": "5.7 h, 104 bits read",
                 "file": "research/…/standup/analysis.md"}],
    "mechanisms": [{"name": "act-out: a voice, a body", "weight": 37.5, "source": "standup",
                    "example": "short quote, under 15 words", "likes": 311, "note": "why it lands"}],
    "where": [{"place": "novela / TV posts", "share_pct": 42, "note": "like-weighted joke share"}],
    "lessons": ["8-12 lessons for short content, each with its evidence"],
    "red_lines": ["what gets laughs there and stays off-limits for a brand"]
  },

  "aimed_vs_showed_up": [{"aimed": "working parents (12 of 19 ads)", "showed_up": "WhatsApp-heavy young adults",
                          "evidence": "1 of 169 reviews after the ads began", "source": "a01-a19, r01"}],
  "limits": ["what could not be read, sample limits"]
}
```

The segment fields `who` to `aimed_at_today` are the shape `audience-profile` reads (step 3 Strategy); fill them in
every run that has a brand. `aimed_vs_showed_up` is for a brand run (`references/brand-audience.md`); leave it out of a
pure culture run. `scripts/vetto_block.py` turns this file into the short block saved in Vetto (SKILL.md, step 9).

`market_moves` is optional (the market layer: `references/market-moves.md`, step 5b): what competitors, the category and the
culture's winners do in copy and in look, the gaps against the audience, and the open ground. Short form in
`avatars.json`, the long text in `market/moves.md`; `vetto_block.py` copies it as it is.

`humour` is optional (the humour layer: `references/standup.md`, `references/comment-pages.md`). When present the page
shows it as "De ce râd" after the summary: sources, mechanisms as bars (by `weight`, or by `count` when there is no
weight), where humour lives (`share_pct` bars), lessons and red lines. Quotes there follow the same 15-word rule;
stand-up quotes stay under 12 words.

How it shows on the page: every `look` and `world` field gets its own labelled row, so write each as a short phrase;
`voice` lines are shown in quotes, in the audience's language; post cards show followers and reach as a multiple of
them; `files` paths are listed above the dossier; a `draft` avatar carries a "schiță" chip.

What `--check` enforces (errors stop the build; warnings are shown):
- every avatar rests on at least two different posts (in `evidence` and `most_them`) and has a confidence and a why;
- every quote (`voice`, `evidence`, post `quotes`) is under 15 words, not counting a translation in [brackets] or
  emoji; an on-screen or audio quote has `"likes": null` and its `src`;
- a `voice` line shares no run of 8+ words with any comment; post quotes and avatar evidence quotes (src comment) are
  found in the post's `meta` comments, with the same likes (warning). Instagram comments are not in `meta`, so check
  those against `ig-comments.md` by hand;
- an avatar on one post passes only as a draft on a post with 30+ comments;
- every post code, segment id and avatar id that is referred to exists; every image exists;
- every word in a code card is `fast` or `slow`;
- every AI avatar has a rung, at least one audience avatar, a gesture (save, send, comment) on itself and on each of
  its five posts (warning if not five), words marked fast or slow, a cringe list, risks, a cast fit, a prompt seed
  and a native check;
- Instagram posts with saves or shares filled in (not public there): warning.
