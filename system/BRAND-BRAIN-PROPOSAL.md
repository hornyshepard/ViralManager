# Brand brain: proposals for the open rows

Written on 5 Oct 2026, from rulebook version 7, for Dumitru and Alina to approve. Nothing here is in the live rulebook yet.

Why: the audit of 5 Oct 2026 found the brand material thin. 19 of 31 rows were "to confirm"; the recurring format was "to create"; only 4 rows had a YES example and 1 had a NO example. The swap test judged only 3 of 12 generated lines "only FeedMe".

Rows 8, 9 and 10 (colours, typeface, slogan) now follow the FeedMe brand book (feedmeplzthanks.com, 5 Oct 2026), which replaced the guesses from the site. The engine also writes them at start (`engine/lib/brandbook.js`), with the brand book's own sections.

What is here:
- a proposed text, a YES and a NO for each of the 19 rows "to confirm" and for the recurring format ("to create");
- YES and NO examples for the 7 Offer and Audience rows. Their text stays as confirmed ("ok");
- the 4 "fixed" red lines and the final test are not touched.

Sources: the live rulebook; `system/CONTENT-BRAIN.md`; `system/APP-SPEC.md`; `brand-brain-offer-audience.md`; `creative/4-create` (create-lines, create-claims, create-angles, create-formats, create-hook-types); `PRODUCTION.md`; `campaign.json`; `production/statics/concepts.json`; the swap verdicts in the database (skills test items, ad suggestion 1); the facts Dumitru confirmed on 4 and 5 Oct 2026.

## How the YES and NO examples were chosen

The swap test asks: could another brand post this unchanged? Its past verdicts show what passes:
- "swipe" alone fails. The judge reads it as Tinder ("stop debating. just swipe.", "Swipe. Done.");
- "02:47. fridge empty" and the group chat alone fail as any delivery app (UberEats, Thuisbezorgd);
- these passed as "only FeedMe": the name play ("empty fridge, full app. feed me pls, thanks."); Surprise me ("can't decide? let surprise me choose", ad suggestion 1); group ordering ("group swipes, one order, done."); BLOB ("too tired to choose, so the blob chose for me."); the slogan.

The judge sees FeedMe's name and handle as `[brand]`, so a YES cannot lean on the handle alone: the idea has to be ours.

So every YES carries at least one of FeedMe's own codes: the name play; Surprise me; the group swipe with one order; BLOB; the slogan; the confirmed voucher. Every NO is a line any delivery app could post, with the reason in parentheses. The reason goes into the prompt with the example.

These examples were checked by hand against those verdicts. They have not been through the paid swap test. Once approved, one swap run on the 27 YES lines costs a few cents and confirms them.

Every YES also follows the Offer section: no prices, no delivery times, no restaurant names, no city range, no numbers, and a voucher names only its own value.

## Decisions for Dumitru

1. **The voice** (row 4). Recommended: short lowercase meme language, with deadpan as one tone inside it. The proposal is written that way.
2. **BLOB is the final mascot** (rows 7 and 18). The deck says "no final pick yet"; the statics already use BLOB.
3. **The recurring format** (row 11). Pick one or both: "day N of surprise me"; "the group swipe". Each needs a real person on camera with their consent.
4. **Competitor names in Positioning** (row 17). The current text names UberEats and JET. The proposal drops them, because the row goes into every prompt and ads never name a competitor.
5. **Out of bounds** (row 6) and **banned words** (row 4) are guesses. Approve or edit them.
6. **"Office lunch" as a Radar territory** (row 6). It needs a small code change, in a separate PR.

## How to apply after approval

`engine/scripts/brand-apply.js` reads this file or `BRAND-BRAIN-PROPOSAL.json` next to it. The JSON is the same content; a test checks that the two agree. Edit either one, but keep them the same.

- Try it on a copy first: `sqlite3 data/engine.db ".backup /tmp/brand-copy.db"` (a plain `cp` can miss recent writes), then `node scripts/brand-apply.js --db /tmp/brand-copy.db --approve 1,2,4 --dry-run`.
- Then on the live database, from the engine folder: `node scripts/brand-apply.js --db data/engine.db --approve <the approved ids> --by Dumitru`.
- Approved rows get "ok". The other proposed rows get the new text and examples with "to confirm". An "ok" Offer or Audience row changes only when its id is approved.
- It takes a backup first (`data/backups/engine-before-brand-apply-<time>.db`) and saves a new rulebook version, as the Brand brain's Save does.
- A row whose text was edited in the Brand brain after 5 Oct is skipped, so nobody's edit is lost. `--force` applies it anyway.

## Summary

| Row | Section | Proposed, in one line | Confidence |
|---|---|---|---|
| 17 | Positioning | Dish-first app in NL: swipe dishes, Surprise me, group ordering, adaptive recommendations; no competitor names. | high |
| 18 | Personality: the brand as a person | The hungry working student, one clear person, and BLOB is that person. | medium |
| 19 | Big idea | The enemy is the dull experience, never a named app or its users. | high |
| 20 | ICP: who we talk to | Text kept; adds: speak through the situation, never only "students in Amsterdam". | high |
| 1 | Trait 1 | Playful, not serious; one joke per piece, on the moment of choosing. | high |
| 2 | Trait 2 | Friendly, not corporate: a friend in the group chat, plain words. | high |
| 3 | Trait 3 | Bold and quick on rising trends, close to Dutch city and student life. | medium |
| 4 | Voice | Short lowercase meme language; deadpan is one tone inside it; a list of banned words. | medium |
| 5 | Humour | Adapt what is viral; laugh at the moment of choosing, never at people. | high |
| 6 | Territories | Territories mapped to the ICPs; student budget only through the voucher; an out-of-bounds list. | medium |
| 21 | Content: the funnel | Text kept; BOFU uses only the confirmed voucher, UGC means real people, an anchor per stage. | high |
| 22 | Content: test and scale | Text kept; a piece wins on the locked test rule, one variable at a time. | high |
| 23 | Real life | Text kept; merch carries the name play, never the logo alone. | medium |
| 7 | Code: mascot | BLOB is the mascot, illustrated, on model, only with a yes, never a customer. | medium |
| 8 | Code: colours | Cream background, ink text, one coral accent per frame. | medium |
| 9 | Code: typeface | Barlow Condensed: bold capitals for headlines, lowercase captions. | medium |
| 10 | Code: slogan | The slogan as is; its shape once per sprint with a FeedMe Y, never "just swipe". | high |
| 24 | Code: name play | The name play once per piece; "feed me pls, thanks" in copy, "feedmeplzthanks" as handle. | high |
| 11 | Code: recurring format | Two weekly formats: "day N of surprise me" and "the group swipe". | low |
| 15 | Red line | Laugh at situations, never at bodies, diets, accents, jobs or budgets. | high |
| 25 | Offer: what only FeedMe does | Text unchanged; YES and NO added. | high |
| 26 | Offer: proof | Text unchanged; YES and NO added. | high |
| 27 | Offer: objections | Text unchanged; YES and NO added. | high |
| 28 | Offer: deals and call to action | Text unchanged; YES and NO added. | high |
| 29 | Audience: false beliefs | Text unchanged; YES and NO added. | high |
| 30 | Audience: myths | Text unchanged; YES and NO added. | high |
| 31 | Audience: the common enemy | Text unchanged; YES and NO added. | high |

## The rows

In the order of the Brand brain. For rows that already had examples, the YES keeps them and adds a new one after " · ".

### Row 17 · Positioning

Status now: to confirm. Confidence: high.
Needs from the team: Since when FeedMe runs, and in which cities first.
Why it changes: The current text names UberEats and JET. The Offer section bans competitor names in ads, and this row goes into every prompt, so the proposal says "other delivery apps".

**Current text**

```text
WHAT: feedmeplzthanks is a new food-delivery app, launching in the Netherlands, with a unique and entertaining way of ordering. HOW: a swipe-like way of choosing what to eat, plus group ordering, a much funnier way to choose and order than current competitors (UberEats, JET). WHAT FOR: people choose and control everything in their lives every day; ordering food should not be only rational, because eating should not be only rational. It should be fun and easy, and so are we. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
WHAT: feedmeplzthanks is a new food-delivery app in the Netherlands, with an entertaining way to choose and order. HOW: you swipe real dishes instead of reading restaurant menus; Surprise me picks when nobody can decide; with group ordering everyone swipes and the group gets one order; recommendations adapt to you over time. It is a funnier way to choose than other delivery apps. WHY: people choose and control everything in their lives every day. Ordering food should not be only rational, because eating is not only rational. It should be fun and easy, and so are we. (Source: FeedMe Brand deck; features confirmed 4 Oct 2026.)
```

**YES**

```text
other apps hand you a menu. we hand you a dish: swipe or skip, or let surprise me pick.
```

**NO**

```text
"The easiest way to order food online." (Any delivery app could post it: no dish, no swipe, no name play.)
```

### Row 18 · Personality: the brand as a person

Status now: to confirm. Confidence: medium.
Needs from the team: A yes that BLOB is this person.
**Guess:** "BLOB is this person" is a guess from the statics, where BLOB already plays the tired student.

**Current text**

```text
A young, busy working student, always hungry for something new: new cuisines, new dishes, new places with great food. The life of the party: when it is time to order food or go for lunch, it is the one recommending where and what everyone should eat. It has little time and does not spend it on boring stuff. Today the brand reads chaotic in personality, fun and playful in branding and visual identity; the goal is one clear person, expressed through a mascot. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
A young, busy working student, always hungry for something new: new cuisines, new dishes, new places with great food. The life of the party: when it is time to order food or go for lunch, it is the one who says where and what everyone eats. It has little time and does not spend it on boring stuff. BLOB is this person (see Code: mascot). Every piece sounds like this one person, so the brand stops reading chaotic; the visual identity stays fun and playful. (Source: FeedMe Brand deck.)
```

**YES**

```text
i don't read menus. i swipe dishes. feed me pls, thanks
```

**NO**

```text
"We're passionate about bringing you the best food experience." (A company talking, not a person. Any brand could post it.)
```

### Row 19 · Big idea

Status now: to confirm. Confidence: high.

**Current text**

```text
Create a common enemy: boring, soulless delivery apps. FeedMe brings the fun and joy. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
Create a common enemy: boring, soulless delivery apps. FeedMe brings the fun and joy. The enemy is the experience (lists, menus, the same three orders), never a named competitor and never the people who use those apps (see Audience: the common enemy). (Source: FeedMe Brand deck.)
```

**YES**

```text
other apps: a menu the length of a thesis. us: one dish at a time, or surprise me picks.
```

**NO**

```text
"Tired of boring apps? Try something new." (Any new app could say it. It names the enemy but shows no FeedMe difference.)
```

### Row 20 · ICP: who we talk to

Status now: to confirm. Confidence: high.

**Current text**

```text
Jane, 19, student. Channel: TikTok. Goal: discover cool new places with tasty food. Pain: spends several minutes finding something new and interesting. What helps: the swipe way of choosing what to eat.
Nico, 26, corporate. Channels: TikTok Ads, word of mouth. Goal: order tasty food fast. Pain: does not like the canteen, does not want to go to the supermarket (Appie), has no time to cook at home, so at the office he is short on time and options. What helps: recommendations that adapt to him, group ordering.
Andrew, 21, fresh graduate / junior corporate. Channel: TikTok. Goal: order great food fast, mostly as a group order where everyone gives input. Pain: does not want to spend a lot of time or money on food. What helps: group orders, offer pop-ups. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
Jane, 19, student. Channel: TikTok. Goal: discover cool new places with tasty food. Pain: spends several minutes finding something new and interesting. What helps: the swipe way of choosing what to eat.
Nico, 26, corporate. Channels: TikTok Ads, word of mouth. Goal: order tasty food fast. Pain: does not like the canteen, does not want to go to the supermarket (Appie), has no time to cook at home, so at the office he is short on time and options. What helps: recommendations that adapt to him, group ordering.
Andrew, 21, fresh graduate / junior corporate. Channel: TikTok. Goal: order great food fast, mostly as a group order where everyone gives input. Pain: does not want to spend a lot of time or money on food. What helps: group orders, offer pop-ups. (Source: FeedMe Brand deck.)
All three live in the Netherlands. A piece speaks to one of them through the situation, not the persona name, and never narrows the audience to "students in Amsterdam" unless the sprint says so. Andrew's "offer pop-ups" means the sign-up voucher in the Offer section, nothing else.
```

**YES**

```text
lunch break: 30 min. canteen: no thanks. office group swipe, one order.
```

**NO**

```text
"Perfect for students on a budget!" (Any app could post it. It has no FeedMe code and narrows the audience to students.)
```

### Row 1 · Trait 1

Status now: to confirm. Confidence: high.
**Guess:** "One joke per piece, on the moment of choosing" is our reading of the deck, not a deck line.

**Current text**

```text
We are fun and playful, not serious. Funny, fresh, joyful is how we want to be seen. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
We are fun and playful, not serious. Funny, fresh, joyful is how we want to be seen. Every piece has one joke, and the joke lands on the moment of choosing food, not on the food. (Source: FeedMe Brand deck.)
```

**YES**

```text
me: i'm not hungry. also me, 4 swipes later: feed me pls, thanks
```

**NO**

```text
"Hungry? We've got you covered." (Any delivery app could post it. No joke, no FeedMe code.)
```

### Row 2 · Trait 2

Status now: to confirm. Confidence: high.

**Current text**

```text
We are friendly and accessible, not corporate or exclusive. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
We are friendly and accessible, not corporate or exclusive. We sound like a friend in the group chat: "you" and "we", plain words, no jargon, no "dear customer". Anyone can join the swipe. (Source: FeedMe Brand deck.)
```

**YES**

```text
ok group chat, everyone swipe. one order. feed me pls, thanks
```

**NO**

```text
"Discover a world of culinary possibilities, delivered to your door." (Corporate tone. Any delivery app could post it.)
```

### Row 3 · Trait 3

Status now: to confirm. Confidence: medium.
Needs from the team: Which cities we may show or name in footage (the Offer section still has "which cities first" open).
**Guess:** "While it is still rising" and the list of city details are ours, not the deck's.

**Current text**

```text
We are progressive, bold and dynamic, not traditional, understated or steady. On the personality sliders we also lean urban (not natural) and a little familiar rather than disruptive: close to everyday city and student life. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
We are progressive, bold and dynamic, not traditional, understated or steady. We take a trend while it is still rising, not when it is everywhere. We lean urban and a little familiar rather than disruptive: close to everyday city and student life in the Netherlands, such as the bike, the rain, the tiny kitchen, the study break. (Source: FeedMe Brand deck.)
```

**YES**

```text
dutch rain, no bike, empty fridge. surprise me, it's your call.
```

**NO**

```text
"Fast. Fresh. Delivered." (Traditional and careful. Any delivery app could post it.)
```

### Row 4 · Voice

Status now: to confirm. Confidence: medium.
Needs from the team: Decision: meme voice with deadpan inside it (recommended), or deadpan as the main voice. Approve or edit the list of banned words.
**Guess:** The banned words are a guess, taken from generic delivery ads.

**Current text**

```text
User-native: it should feel like a Gen-Z intern made it, not like marketing. User-native communication is how we bring authenticity into an AI-slop content market, especially for memes and Gen-Z. Short, lowercase, in the language of memes and comments; the deck examples are in English. The name works as a phrase: "feed me pls, thanks". (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
User-native: it should feel like a Gen-Z intern made it, not like marketing. User-native communication is how we bring authenticity into an AI-slop content market, especially for memes and Gen-Z. Short, lowercase, in English, in the language of memes and comments. Deadpan is one tone inside this voice, for flat status-report jokes; it is never the default. The name works as a phrase: "feed me pls, thanks". Words we do not use: "craving", "delicious", "mouth-watering", "at your fingertips", "satisfy your hunger", and "download now" in the hook. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**YES**

```text
"ok, i got my feedmeplzthanks, now what should i do?" · "babe wth is michelin / just feed me pls, thanks" · "status: hungry. plan: none. surprise me: on it."
```

**NO**

```text
Content that feels marketed: "Craving something delicious? Order now!" (Any delivery app could post it: marketing words, no FeedMe code.)
```

### Row 5 · Humour

Status now: to confirm. Confidence: high.

**Current text**

```text
TikTok-cringe, memes, trends and comments: we adapt what is already viral to get attention and views. We want to be the new meme page, because Gen-Z is most of our audience and most of TikTok. The common enemy is boring, soulless delivery apps; we bring the fun and joy. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
TikTok-cringe, memes, trends and comments: we adapt what is already viral to get attention and views. We want to be the new meme page, because Gen-Z is most of our audience and most of TikTok. We laugh at the moment of choosing: the endless scrolling, the group chat, the same three orders, the empty fridge. The common enemy is boring, soulless delivery apps; we bring the fun and joy. We never laugh at people (Red line). (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**YES**

```text
"feed me hard pls thanks" on a pizza poster · a cringe trend remade with FeedMe attributes · "pov: you said 'i don't mind' and surprise me took that personally"
```

**NO**

```text
"When the food finally arrives 😍" (A generic food meme. Any app or restaurant could post it.)
```

### Row 6 · Territories

Status now: to confirm. Confidence: medium.
Needs from the team: Approve the out-of-bounds list. Decide whether "Office lunch" becomes its own Radar territory (a small code change in engine/lib/db.js TERRITORIES).
**Guess:** The out-of-bounds list is a guess.

**Current text**

```text
From the three ICPs: (1) finding something new and tasty takes minutes (Jane) → Indecision: what do we eat?; (2) office lunch with no time and no good options: canteen food, no time to cook (Nico) → Other, until it has its own territory; (3) group orders where everyone gives input, without spending much time or money (Andrew) → Group chat chaos, Student budget; (4) discovering new places and food in the Netherlands → Life in Amsterdam / NL. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
We talk about the moments around choosing food. From the three ICPs:
(1) Jane, finding something new and tasty takes minutes: Indecision: what do we eat?; Same 3 orders.
(2) Nico, office lunch with no time and no good options: filed as Other until the Radar has an "Office lunch" territory.
(3) Andrew, group orders where everyone gives input without much time or money: Group chat chaos; Student budget. Student budget is told through the sign-up voucher, never through prices.
(4) Discovering new places and food in the Netherlands: Life in Amsterdam / NL.
Also allowed: 3am hunger; Exams and deadlines; Parties and after; Food as mood / identity.
Out of bounds: diets and bodies; health claims; drunkenness as the punchline. (Source: FeedMe Brand deck.)
```

**YES**

```text
9 people in the group chat, 9 opinions. everyone swiped, one order. feed me pls, thanks
```

**NO**

```text
"Late-night cravings? We deliver till late." (Any app could post it, and it claims opening hours we cannot claim.)
```

### Row 21 · Content: the funnel

Status now: to confirm. Confidence: high.

**Current text**

```text
TOFU (goal: views): cheap, hand-made, funny and relevant content that adapts what is already viral: TikTok-cringe, trends, memes, comments. 5–10 pieces a day; needs rigorous trend-hunting so we do not fall behind.
MOFU (goal: follows, reposts, shares): human-talking, intentional content that feels useful, new and relevant: UGC, product-showcase reviews, trend adaptations. It touches the audience's pains and desires and brings in the product in a relevant way, not only a funny one.
BOFU (goal: comments, clicks in bio, sign-ups): a rational reason to download and order: offers, promos, a welcome sign-up bonus, vouchers, collabs. Retarget the most engaged MOFU viewers.
The chain we measure: organic engagement → clicks in bio → sign-ups. (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
TOFU (goal: views): cheap, hand-made, funny and relevant content that adapts what is already viral: TikTok-cringe, trends, memes, comments. 5–10 pieces a day; needs rigorous trend-hunting so we do not fall behind.
MOFU (goal: follows, reposts, shares): human-talking, intentional content that feels useful, new and relevant: real people's own footage (never AI customers), product-showcase reviews, trend adaptations. It touches the audience's pains and desires and brings in the product in a relevant way, not only a funny one.
BOFU (goal: comments, clicks in bio, sign-ups): a rational reason to download and order: the sign-up voucher from the Offer section, and later collabs. No other offer exists until the Offer section lists it. Retarget the most engaged MOFU viewers.
The chain we measure: organic engagement → clicks in bio → sign-ups. (Source: Funnel Matrix deck.)
The anchor by stage: TOFU uses the name play, BLOB or a recurring format; MOFU shows a feature on screen; BOFU names the voucher.
```

**YES**

```text
can't decide? let surprise me choose. create an account, your €10 voucher is there.
```

**NO**

```text
"Order now and get a discount on your first order!" (Any app could post it, and "a discount" is vaguer than the confirmed voucher.)
```

### Row 22 · Content: test and scale

Status now: to confirm. Confidence: high.
**Guess:** The examples here are a practice, not a line, because the row is about process.

**Current text**

```text
Make a variety of formats and trend adaptations and analyse the results every 3 days: analyse, adapt, change, create, scale. Ad money goes only to winning content units, each tested for 3–5 days (TikTok + TikTok Ads, Instagram / Facebook Ads). (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
Make a variety of formats and trend adaptations and analyse the results every 3 days: analyse, adapt, change, create, scale. Ad money goes only to winning content units, each tested for 3–5 days (TikTok + TikTok Ads, Instagram / Facebook Ads). A piece wins on the sprint's locked test rule, not on feel. One variable changes at a time. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**YES**

```text
3 hooks on the same "day N of surprise me" clip, 3 days each; the winner gets the ad money.
```

**NO**

```text
Boosting every post a little. (Spreads money over pieces nobody has tested.)
```

### Row 23 · Real life

Status now: to confirm. Confidence: medium.
Needs from the team: Which student associations, and how many vouchers a collab may use.

**Current text**

```text
Content + ads + real-life interaction. Collab with student associations: free vouchers in exchange for reviews and UGC. Merch that does not feel branded, spread at student associations and student parties, and filmed there (vox pops, photos, videos). Private launch parties for student associations, and B2B lunch breaks with merch and promoters for nearby companies. PR stunts. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
Content + ads + real-life interaction. Collab with student associations: free vouchers in exchange for reviews and UGC. Merch that does not feel branded, spread at student associations and student parties, and filmed there (vox pops, photos, videos). Private launch parties for student associations, and B2B lunch breaks with merch and promoters for nearby companies. PR stunts. Merch carries the name play, never the logo alone. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**YES**

```text
"will you feed me?" private party invite · "onlyfeedme" cap · t-shirt with a delivery-scooter photo and a QR code · a tote that says "feed me pls" on one side and "thanks" on the other
```

**NO**

```text
A cap with the logo and "best food delivery". (Branded merch any app could print.)
```

### Row 7 · Code: mascot

Status now: to confirm. Confidence: medium.
Needs from the team: Confirm BLOB is the final pick (the deck says "no final pick yet") and that the statics reference sheet is the one to follow.
**Guess:** That BLOB won is taken from the statics and the memory notes, not from the deck.

**Current text**

```text
The personality lives in a mascot: the hungry working student (see Personality). Directions explored, no final pick yet: a drop-shaped character with headphones; a minimal stick figure with a full emotion set (confident, cool, tired, annoyed, joyful, thinking, surprised, sad, frustrated, shy, excited, skeptical, observing, angry, loving); a mouth creature in three styles (experimental, realistic lips, hybrid cartoon); a round blob face (A/B); hand-drawn emoji faces ("I'm excited", "I'm confused", "IDK", "I'm speechless"). Whichever wins needs a wide range of reactions, because it reacts to situations. (Source: FeedMe Brand deck.)
```

**Proposed text**

```text
BLOB is the mascot: the hungry working student (see Personality), drawn as an illustration and kept on model with the reference sheet in production/statics. It reacts to the moment with its emotion set: tired, annoyed, thinking, shy, smug, excited, loving. It appears only when Dumitru or Alina said yes for that piece. It is never a realistic AI figure and never shown as a customer. The other directions from the deck (drop with headphones, stick figure, mouth creature, emoji faces) are parked. (Source: FeedMe Brand deck.)
```

**YES**

```text
too tired to choose, so the blob chose for me.
```

**NO**

```text
A cartoon burger with a face saying "yum!" (Any food brand's mascot. It is not BLOB.)
```

### Row 8 · Code: colours

Status now: to confirm. Confidence: high.
Why it changes: The FeedMe brand book (5 Oct 2026) gives the colours, so this replaces the earlier proposal, which was guessed from the site (coral #FF5C5C, "one coral thing per frame"). The engine writes the same text at start (lib/brandbook.js) while the row still holds its first text.

**Current text**

```text
Cream #FCF1D4, ink #16100C, coral #FF5C5C (from the site).
```

**Proposed text**

```text
Paper. Ink. A little impulse. The ground is cream #FCF1D4; ink #16100C gives everything its shape; pink #FF2F89 is the impulse that tells you where to go next (the button, the reason, the one word to notice); paper #FFFFF6 lifts a surface. The accents earn their place: butter #F6E7C3, yellow #FFE22D, mint #6ED274, sky #4BC6FA, orange #FF9A38, lilac #C2A3FA and tag red #CD2622, mixed for variety, rhythm and contrast across tags and stickers. A colour never stands for a cuisine or a craving. Yellow marks the arrival time on the recommendation card; butter is the flat fill of information. The face keeps its own ink #010101 and tongue pink #FF5087. Colour never explains an action on its own. (Source: FeedMe brand book, p. 5, 8-9, 17-18, 25, 30.)
```

**YES**

```text
Ink words on cream, one pink button.
```

**NO**

```text
Coral #FF5C5C (a guess from the site, not a FeedMe colour) · a colour tied to a cuisine (sushi always blue)
```

### Row 9 · Code: typeface

Status now: to confirm. Confidence: high.
Why it changes: The FeedMe brand book (5 Oct 2026) gives the typefaces, Lilita One and Onest, so this replaces the earlier proposal, which was guessed from the current videos (Barlow Condensed in capitals). The engine writes the same text at start (lib/brandbook.js) while the row still holds its first text. The drawings keep Barlow Condensed until the two font files are added.

**Current text**

```text
Barlow Condensed.
```

**Proposed text**

```text
Two typefaces, each with one job. Lilita One (display, regular 400) brings the confidence: headlines, dish names, totals and counts, as short confident statements with tight line spacing and room around the words. Onest (reading, variable 100-900) makes the conversation easy: 500 for text, bolder weights for prices and key details, and labels in Onest bold, uppercase, with a little tracking, never long passages. The main thought is set in Lilita One, the useful details in Onest. The wordmark is "Feed Me" in Lilita One beside the face. (Source: FeedMe brand book, p. 10-14.)
```

**YES**

```text
"One good pick." in Lilita One; "€ 22,50" in bold Onest right under the dish name
```

**NO**

```text
Barlow Condensed (not a FeedMe typeface) · a long paragraph in Lilita One · a third typeface
```

### Row 10 · Code: slogan

Status now: to confirm. Confidence: high.
Why it changes: The FeedMe brand book (5 Oct 2026) keeps the promise exactly as written, so this replaces the earlier proposal, which reused its shape ("Stop X. Just Y.") and changed its words. The engine writes the same text at start (lib/brandbook.js) while the row still holds its first text.

**Current text**

```text
"Stop scrolling. Just eat."
```

**Proposed text**

```text
"Stop scrolling. Just eat." is the promise, exactly as written: the same words, in the same order, with both full stops. Line breaks can follow the format. It stays the same on the cover, in campaigns and in the footer; product prompts can vary with the task. (Source: FeedMe brand book, p. 2, 4, 36.)
```

**YES**

```text
"Stop scrolling." and "Just eat." on two lines
```

**NO**

```text
"Stop scrolling, just eat!" · "Just eat. Stop scrolling." · "Stop the scroll."
```

### Row 24 · Code: name play

Status now: to confirm. Confidence: high.

**Current text**

```text
The name is the line. Posters, merch and captions play on "feed me pls, thanks". (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
The name is the line. Posters, merch and captions play on "feed me pls, thanks". Use it once per piece: as the sign-off, the punchline or the caption's last words. Write "feed me pls, thanks" in copy and "feedmeplzthanks" for the handle and the app. (Source: FeedMe Brand deck.) (Source: Funnel Matrix deck.)
```

**YES**

```text
"will you feed me?" · "feed me hard pls thanks" · "babe wth is michelin / just feed me pls, thanks" · anime poster "feed me pls" / "thanks!" · "onlyfeedme" · "food waiting music" playlist · "empty fridge, full app. feed me pls, thanks."
```

**NO**

```text
"Feed your cravings!" (A pun every food brand uses. It is not our name.)
```

### Row 11 · Code: recurring format

Status now: to create. Confidence: low.
Needs from the team: Pick one or both formats. Name who films "day N of surprise me" and who gives consent to be on camera. Confirm a group can be filmed for "the group swipe".
**Guess:** Both formats are our proposal, built from the confirmed features (Surprise me, group ordering) and the Offer's proof rule (a real dish, a real reaction).

**Current text**

```text
Pick 1–2 and give them a name. Candidates from the Funnel Matrix deck, all saved in the Radar: TOFU: "when x (or y) do z", "how x sounds", "nothing compares", "vibes photo dump", text-on-photo POV ("ok, i got my feedmeplzthanks, now what should i do?"), global trend adaptations (like NS). MOFU: "apps you need" / lifehacks, reviews, "things i love about", the "daily mail" trend, niche recommendations, well-known formats with FeedMe attributes ("things that are worth the money: netherlands edition"). (Source: Funnel Matrix deck.)
```

**Proposed text**

```text
Two named formats, each posted at least once a week, so people learn them.
(1) "day N of surprise me" (TOFU, 10 to 15 s): a real team member lets Surprise me pick dinner every day and films their own reaction when the real dish arrives. The count goes up; the opening line and the end card stay the same.
(2) "the group swipe" (TOFU and MOFU, 15 to 20 s): a real group (friends, a student association) says what everyone wants, everyone swipes, and the reveal is the one order the group gets.
BLOB may host an episode only with Dumitru's or Alina's yes. Other candidates stay in the Radar: "when x do z", "how x sounds", "things that are worth the money: netherlands edition". (Candidates from the Funnel Matrix deck.)
```

**YES**

```text
day 12 of letting surprise me pick dinner. today: dumplings. i was not consulted.
```

**NO**

```text
"What I eat in a day" with food from three restaurants. (A format every food account owns. No FeedMe step in it.)
```

### Row 15 · Red line

Status now: to confirm. Confidence: high.

**Current text**

```text
We laugh at situations, not at people.
```

**Proposed text**

```text
We laugh at situations, not at people: the scrolling, the fridge, the group chat, the app that makes you read menus. Never at a body, a diet, an accent, a job, a nationality or someone's budget. When we tease the viewer, we tease ourselves first.
```

**YES**

```text
the group chat, 45 min into "anything is fine". everyone swiped. one order. feed me pls, thanks
```

**NO**

```text
"When your friend orders a salad again 🙄" (It laughs at a person's choice, and any food account could post it.)
```

### Row 25 · Offer: what only FeedMe does

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
group swipes, one order, done.
```

**NO**

```text
"Thousands of restaurants, delivered fast." (Any app could post it, and it claims a range and a speed we cannot claim.)
```

### Row 26 · Offer: proof

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
screen recording: surprise me lands on a real dish nearby, then the same dish at the door. text: "surprise me did this".
```

**NO**

```text
"Rated 4.9 by thousands of happy customers." (A number we do not have. Any app could post it.)
```

### Row 27 · Offer: objections

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
"i still won't know what i want." fair. surprise me picks. feed me pls, thanks
```

**NO**

```text
"Why switch? Because we're better." (It answers no real objection. Any app could post it.)
```

### Row 28 · Offer: deals and call to action

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
create an account and your €10 voucher is there. surprise me does the rest.
```

**NO**

```text
"Up to 50% off your first order!" (An "up to" deal we do not have. Any app could post it.)
```

### Row 29 · Audience: false beliefs

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
"all delivery apps are the same." same food, sure. but here the whole group swipes and gets one order.
```

**NO**

```text
"Not all apps are created equal." (Vague. Any app could post it.)
```

### Row 30 · Audience: myths

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
more choice is not better. one dish at a time, swipe or skip. feed me pls, thanks
```

**NO**

```text
"The biggest selection in town." (It repeats the myth. Any app could post it.)
```

### Row 31 · Audience: the common enemy

Status now: ok. Confidence: high.

**Proposed text:** unchanged.

**YES**

```text
same three orders again? let surprise me pick.
```

**NO**

```text
"Delivery apps are boring. We're not." (It says it but shows nothing. Any new app could post it.)
```
