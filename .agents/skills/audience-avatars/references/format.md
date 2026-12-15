# The format family

Read first from 10 LARP posts (26 Nov 2026), then checked on 31 posts in three other cultures (Pilates, run club,
Romanian/Moldovan diaspora). Use it to search (step 2) and to tag every post (step 4).

**One idea.** A community is shown through its objects, words and places, so the viewer says either "that's me /
that's you" (and sends it) or "I want that" (and saves it). A person is optional; the kit is the content.

**Stay close to the reference set (Dumitru, 1 Dec 2026).** The format this skill reads is the one in the ten LARP
posts the team sent on 26 Nov: starter packs and their close kin, where the objects carry the post. Those are builds
**A-F** below, with the title frames "X starter pack", "POV: X after a month", "types / N levels of X", "how to X like
a pro", "what's missing?". Look for these first and above all: in each segment at least 8 of 10 posts are A-F, and
the best of them look like the LARP posts (a flat-lay, a cut-out grid, a labelled collage, a tier list). Builds G-M
are near relatives, not the target: use one only when a segment has too few A-F posts, at most two per segment, and
say why in the list shown to the team. A vox-pop, a raw clip or a talking head is not this format, however well it
shows the culture.

**Many executions.** Five axes vary on their own. Inside A-F, aim for a spread across them in each segment.

## 1. Build (how the objects are shown)

A-F are the reference set; G-M are near relatives, used sparingly (see above).

| Code | Build | What it looks like |
|---|---|---|
| A | Real flat-lay | the creator's own objects, top-down on a real surface (bed, marble, desk, a gym bag tipped out); sometimes filmed as a slow pan |
| B | Cut-out grid | product cut-outs on white, no person, a title on top; Pinterest or shopping-list look |
| C | Labelled meme collage | a "specimen" person in the middle, items and quoted lines around, a label on everything; the roast starter pack |
| D | Lifestyle photo carousel | found or own photos of people and places, one imperative tip per slide ("Wear…", "Travel a lot") |
| E | Archetype tiers | a title card, then one collage per type or level, with lines the type would say |
| F | Mood board with a story line | cut-outs and phone widgets, no "starter pack" label, one overlay line sets a scene ("his X friend visits him") |
| G | Types skit (video) | one person or a studio plays every type in a row, often numbered (Pilates reel "which one are you") |
| H | Day-in-the-life / routine slides | a timeline of the day, one slide per habit (the "5am that girl" Pilates carousel) |
| I | Receipts carousel | screenshots as proof: group chats, notices, bank or shop receipts, one per slide (Dutch student-house posts) |
| J | Labelled room or object tour (video) | the camera walks a real place and a caption names each odd thing ("things in our house that just make sense") |
| K | Street vox-pop | a host asks people on the street one question; the type reveals itself in the answer |
| L | Raw spectacle clip | a crowd or a scene filmed as it is, with one ironic caption (a society's members outside their house) |
| M | Candid clip | one person caught in a moment (a study hall meltdown), reposted by a meme page |

A build not in the table gets the next letter; the reader writes it in `notes.md`, and whoever runs the skill adds
it here with one line.

## 2. Title frame (the opening words)
"X starter pack" · "POV: X after a month" · "Types / N levels of X" · "How to X like a pro (Pt. N)" · a story or
relationship line · "did I leave any? / what's missing?" (asks for comments) · "that one person in…" ·
"what's in my X bag" · "X girl/boy era" · "things only X will understand".

## 3. Container
single image · still image posted as a video (gets a sound and video reach) · short handheld pan · carousel of 3-23
slides · reel or video skit.

## 4. Stance (who laughs at whom)
roast of others · self-roast or insider joke · earnest aspiration or mood board · native ad dressed as the format ·
engagement bait.

## 5. Words on it
labels on every item · quoted lines the type says · one overlay line only · title only, the objects speak ·
imperatives.

## What the numbers say (TikTok; Instagram shows no saves or shares)
- **Share-heavy** (shares/views above saves/views): recognition or roast, "this is you".
- **Save-heavy**: wishlist, mood board, reference, "I want this".
- **Comment-heavy**: a roll call ("I'm number three") or a debate (socks or barefoot).
- An ad dressed as the format travels badly: in the LARP set the one shop post got 1.4k views against 22k-208k for the
  organic ones.
- Reach far above the follower count (50x and more) means the format carried it, not the account.

## Search queries that worked (logged out)
- TikTok **Photo** tab with the title frame plus the segment ("pilates princess starter pack", "studenten starter
  pack", "types studenten"), the segment's own hashtags from the first good post, and the comments' own words
  ("which one are you"). Videos: **tag pages** (`tiktok.com/tag/studentenhuis`). Top and Video search fail logged out.
- Instagram: hashtag pages need a login. Use the profiles that make or repost the format (a meme page like a
  student humour account, a university's own account, community pages) and open their reels one by one.
- Several phrasings beat scrolling one; the community's own language finds the insiders, English finds the tourists.

Collect links from a search or tag page in the built-in browser (`javascript_tool`):
```js
[...new Set([...document.querySelectorAll('a[href*="/video/"],a[href*="/photo/"],a[href*="/reel/"],a[href*="/p/"]')].map(a => a.href.split('?')[0]))].join('\n')
```
Then rank them with `fetch_posts.mjs <segment dir> --stats-only` before choosing.
