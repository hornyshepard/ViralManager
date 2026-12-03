# From audience avatars to AI avatars

Step 7. The audience avatars say who watches. An **AI avatar** is the invented creator persona this audience would
follow, save and send: a character Vetto could build (a character sheet, then content) to speak inside the culture
without sounding like a visitor. This file turns the profile into 1-3 recommendations per segment. It recommends; it
never generates. Making one goes through `vetto-studio` (character sheet with nano-banana-pro or the best model for
the look), with a cost estimate and a yes.

## Why the rung matters
Every culture has a ladder: newbie → regular → insider → elder (from `profile.md`, section 7). The audience follows
the person **one rung above itself**: close enough to recognise ("she has the same cheap socks"), far enough ahead to
want ("but she already does Lagree three times a week"). Too low and there is nothing to want; too high (the elder,
the expert, the brand) and there is nothing to recognise. The tourist rung is fatal: it is exactly what these
cultures mock. So each AI avatar is placed on a named rung, for named audience avatars.

## Pick the 1-3
- Start from the audience avatars and their **save / send** gestures. A save-heavy avatar wants a persona whose posts
  are lists and kits worth keeping; a send-heavy avatar wants a persona who *is* a type people tag their friends as.
- Prefer personas that cover several audience avatars at once (a life stage they share, a place they meet).
- Offer at least one **save** persona and one **send** persona when the segment has both gestures.
- If the culture is someone's identity or origin (a diaspora, a religion, a nationality), recommend a **human
  co-creator from that culture** as the first option and the AI persona only as the second, and say why: a stranger
  speaking for a community is the cringe these posts punish hardest. Write that in the segment's `ai_note`; it shows
  at the top of the segment's AI section.

## The AI avatar card
- **Name** (invented, not a real creator's name or handle) and **role** in one line ("the regular who films the
  studio bathroom mirror", "the friend who rates everyone's running shoes").
- **Rung** on the segment's ladder, and **for** which audience avatars (ids), with the gesture it aims at (save,
  send, comment).
- **Identity**: age look, presentation, where they live, what they do, one line of backstory the culture would accept.
  **One line in their voice** (under 15 words, built from the segment's words, not quoted from one person).
- **Look**: face direction (no resemblance to a real person), hair, nails and makeup, body, the wardrobe from the
  segment's uniform with **real signs** (wear, the cheap tool, one wrong-but-loved item) rather than the full set,
  accessories.
- **World**: rooms and places, light, camera habits (mirror selfie, flat-lay, POV, phone on the floor), palette,
  typography (TikTok/IG native fonts, Notes app; never a brand font).
- **Voice**: words to use (each marked fast or slow), words never to use, register, emoji and punctuation habits, the
  humour mechanism they use, their stance (self-roast, earnest, deadpan).
- **Five posts** they would make, each in the segment's own formats: build (A-H), title frame, the gesture it aims
  at, and the post in the dossier it echoes. One of them (`"remix": true`) is the segment's best-performing format
  remixed, not copied.
- **Cringe list**: what would make this audience scroll away from them, from section 8 of the profile. Always
  include the AI tells: skin too smooth, perfect symmetry, objects too new, hands, text in the picture that is wrong,
  slang one season late, a brand-account voice.
- **AI risks**: disclosure (TikTok's AI label is turned on by a person, `engine/lib/ailabel.js`), no imitation of a
  real creator, no caricature of a real group, what a native viewer might find offensive.
- **Cast fit**: could Fred May (PS2 airbrush look) or Frank Mey (realistic, pink buzzcut) play this role
  (`system/characters/*/character.json`)? Read each one's `must_keep` and `never`: **yes** if the role fits inside
  them; **partly** if it needs a change the team would have to approve (another outfit, a prop on the `never` list),
  and name the change; **no** otherwise. A new character is the last resort, not the first.
- **Prompt seed** (English, 3-5 sentences): the character-sheet description in the shape of `character.json`'s
  `who` and `outfit` fields, so `vetto-studio` can start from it. No real person's name, no brand logos as the face.
- **Native check**: how to test the persona before building it, cheapest first: a person from the culture reads the
  card and the five posts and marks what is off; or three mock post texts shown to them.
- **Confidence**: high / medium / low, and why.

## What the team learned already (precedents, not rules)
- AI-only content was called a failure in the October tests: the team makes the content and the AI helps. An AI
  avatar here is a character the team directs, never a content machine.
- About 90% of content should look human-crafted, with native fonts. The persona's world follows the segment's own
  look, not Vetto's or a brand's.
- The face and the logo only go on a piece with a yes.
