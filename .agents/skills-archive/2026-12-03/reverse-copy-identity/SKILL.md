---
name: reverse-copy-identity
description: 'Reverse-engineer how a brand that already exists writes and talks, surgically, so Vetto can write new copy its own team would sign: words they own, sentence stress, shapes and length, punctuation, who speaks to whom (je or u), humour, openings and sign-offs, caption and ad structures, microcopy, beliefs, what they never say, and the personality behind it. Works from public text only (site, captions, static ads, text in pictures, replies, packaging, interviews; not speech in videos) and from files the brand gives, never by asking the brand. Ends in a voice book with evidence for every rule, a style check for new text, and a blind proof (write held-out captions from the rules alone). Use when Dumitru or Alina say "reverse engineer la copy", "cum vorbește brandul", "tonul lor", "vocea brandului", "analizează textele lor", "să scriem ca ei", or before any copy for a brand that already has a voice (Lebkov, Toqan restaurants, a new client). Pair it with reverse-visual-identity for the look.'
---

# Reverse copy identity

**The goal.** A brand's voice is a set of decisions repeated hundreds of times: which words, which order, where the
punch lands, who is talking. We find them in everything the brand wrote, measure them, prove we understood them by
writing held-out pieces blind, and only then write anything new. The bar: the brand's own social media person reads
our line and thinks they wrote it.

**What it is for.** A showcase for the brand (Lebkov first): what Vetto understands about how they talk. Nothing is
posted for them.

**Shared with the visual skill.** Same brand folder (`research/<brand>/identity/`, `$B`), same manifest, same rule
shape, statuses and eras: read `../reverse-visual-identity/reference/rules-schema.md` first. Shared scripts (manifest,
contact sheets, book) are in `../reverse-visual-identity/scripts/` (`$V`). This skill's scripts: `$C =
.agents/skills/reverse-copy-identity/scripts/`. Agent briefs: `agents/*.md`. If the visual skill already collected
the brand, start at phase 2 here.

## The procedure

### Phase 1. What the brand said about its own voice (agent: `agents/detective.md`)

A tone-of-voice guide, the agency's case study, founder and team interviews (why they talk like this, who the
character is), job ads for copywriters or social media managers (they often describe the tone in plain words),
the "about" story, press releases, award entries. Output: the "Voice" section of `$B/official.md`.

### Phase 2. Collect every text (agent: `agents/collector.md`, scripts)

```
python3 $V/scripts/manifest.py init $B --brand "<Name>"           # if the visual skill has not
node    $V/scripts/collect_site.mjs https://<site> $B               # site text -> corpus/site/text.json
python3 $V/scripts/collect_social.py $B --url <profile> --source instagram|tiktok
python3 $V/scripts/measure_layout.py $B --ocr                       # text inside pictures (shared OCR cache)
python3 $C/scripts/collect_text.py $B [--add-json found.json]
python3 $C/scripts/collect_text.py $B --stats
```

`collect_text.py` turns all of it into `$B/copy/corpus.jsonl`, one unit per text with its surface (`headline`,
`body`, `button`, `nav`, `footer`, `caption`, `overlay` (words in a static picture), `ad_primary`,
`ad_headline`, `reply`, `packaging`, `menu_item`, `bio`, `interview`), speaker (`brand`, a character's name,
`founder`, `staff`, `customer`, `partner`), language, channel, date and the piece it belongs to. Things agents find
by hand (Spyglass captions, ad texts from the Meta Ad Library, the brand's replies under comments, interview quotes,
reviews) go in with `--add-json` (a list of {text, surface, channel, speaker, date, url, piece}).

- The brand's **replies to comments** are its voice in conversation: get them (Spyglass `getComments`, keep the rows
  where the author is the brand).
- **Customers' words** (reviews, comments) are not the voice. They go in as `speaker: customer` and feed one thing:
  the words people use for the brand, which the brand may borrow.
- **Competitors** (3-5, from `research/<brand>/competitors.md` or the detective) go in a reference file with
  `collect_text.py $B --ref <their captions.json>`, so keyness can say which words are this brand's own and not just
  the category's.
- Held-out units (the pieces held out by the manifest, plus 15% of site headlines) are hidden from every measurer.

### Phase 3. Measure (parallel agents, after the numbers)

```
python3 $C/scripts/textstats.py $B          # per surface and language: length, punctuation, person, formality, openings,
                                            # closings, n-grams, emoji, hashtags, prices, sound play, keyness
python3 $C/scripts/stylometry.py $B --build # the style fingerprint used by the check and the proof
```

| Agent | Brief | Looks at |
|---|---|---|
| Lexicon | `agents/lexicon.md` | words and phrases they own (keyness vs competitors), names for products and people, words the category uses that they avoid, emoji and hashtags |
| Syntax and rhythm | `agents/syntax.md` | sentence length and shape, fragments, lists, line breaks, how a caption breathes, punctuation as rhythm |
| Stress and sound | `agents/stress.md` | where the punch lands (end of the sentence? first word?), caps and emphasis, rhyme, alliteration, puns, rule of three, contrast, the turn |
| Stance and relationship | `agents/stance.md` | who speaks, to whom, je or u, how close, humour type, attitude to the category, competitors, the city, themselves; emotional range |
| Structures and formulas | `agents/formulas.md` | caption skeletons per job, hooks, CTAs, openings and sign-offs, microcopy patterns (buttons, empty states, errors), ad copy shapes |
| Themes and beliefs | `agents/themes.md` | what they stand for, the claims and proofs they repeat, their enemies, their world, what they never claim |
| Surfaces and languages | `agents/surfaces.md` | how the voice shifts between site, Instagram, TikTok, ads, packaging, replies; Dutch vs English and when they mix |

Each writes `$B/copy/rules.<attribute>.jsonl` (ids `C-LEX-01`, `C-SYN-`, `C-STR-`, `C-STA-`, `C-FOR-`, `C-THE-`,
`C-SUR-`), quoting the units (`evidence` = unit ids) and giving numbers.

### Phase 4. Personality, critic

- **Personality** (`agents/personality.md`): from all the rules, the person behind the voice: speaker, one-line
  description, tone dimensions scored 1-5 with evidence (funny-serious, formal-casual, respectful-irreverent,
  enthusiastic-matter-of-fact, warm-cool, plain-ornate, local-global), what they decided and why (labelled
  `inferred` unless stated), the lexicon in and out, the never list, 10 off-brand to on-brand rewrites. Writes
  `personality.json`, `lexicon.json`, `rewrites.md`, `surfaces.md` and the merged `$B/copy/rules.jsonl`.
- **Critic** (`agents/critic.md`, fresh agent): tries to break every rule with counter-quotes, rechecks the numbers on
  a sample, flags vague rules ("friendly tone" is not a rule; "they call the reader 'friend' in 31% of captions and
  never 'customer'" is), then `python3 $V/scripts/book.py $B --apply-critic --skill copy`.

### Phase 5. Blind proof (agents: `agents/writer.md`, `agents/judge.md`)

```
python3 $C/scripts/copy_proof.py $B --briefs --n 10      # held-out units: context only (picture, job, surface), no words
# facts agent (agents/facts.md) reads each original and writes only its facts into the brief, never its wording
# writer agent writes each one from the book + facts + picture -> copy/proof/written.jsonl
python3 $C/scripts/copy_proof.py $B --pairs               # real vs written, shuffled; key hidden
# judge agent (fresh) picks the original in each pair -> copy/proof/judge.json
python3 $C/scripts/copy_proof.py $B --score               # judge accuracy + style distance of every written text
```

Why the facts step: a writer who does not know what happened invents details, and invented details are what give an
imitation away (Lebkov pilot, 1 Dec 2026: 11 of 11 caught). In real work the brand or the team gives the facts; the
proof must test the voice, not the guessing of events.

**Pass:** the judge is right on no more than 60% of pairs, and the written texts' style distance sits inside the
range of the brand's own held-out texts. A fail sends the attributes the judge named back to their measurers.

### Phase 6. The book, the check, the veto

```
python3 $V/scripts/book.py $B          # VOICE.md (+ VISUAL.md) and review.html
```

From then on every new line for the brand can be checked: `python3 $C/scripts/stylometry.py $B --surface caption
--text "<new line>"` says how far it is from their voice and which features are off (too long, no "!", "customer"
instead of "friend"). Record the team's yes or no on rules in `$B/picks.json`.

## Rules for the agents

- Quote exactly; never paraphrase a quote. Keep the brand's spelling, capitals, emoji and line breaks.
- Count before concluding. "Often" means a share with its base ("23 of 41 captions").
- Their mistakes are not their voice: one typo is an accident; the same "mistake" 15 times is a choice.
- A character (Mr. Lebkov) is a speaker of its own: measure it apart from the brand's plain voice.
- Do not write new copy in phases 1-4. The only new text before the book is the blind proof.

## What this skill never does

Ask the brand anything, log in to their accounts, pay, post, or treat customers' words as the brand's voice. It is
free apart from Claude tokens (usually 10-12 agents).
