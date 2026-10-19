# FeedMe creative slip-box

The rules the team and the engine use to find ideas, write concepts, scripts and lines, iterate on winners and learn from tests. One idea per note. Every note is short, has an example, and says where it came from.

## The flow

```
Capture → Explain → Question → Create → Refine → Connect
  what      why it     what we     ideas,     iterate     results become
  comes in  works      bet on      scripts,   on what     tags and new
                                   lines      won         notes
```

| Stage | Note | One line |
|---|---|---|
| Capture | [capture-verbatim](1-capture/capture-verbatim.md) | Build hooks on phrases real people said. |
| | [capture-market-scan](1-capture/capture-market-scan.md) | Weekly Spyglass scan: tag competitor creatives, find the white space. |
| Explain | [explain-awareness](2-explain/explain-awareness.md) | The viewer's awareness stage decides what the hook may say. |
| Question | [question-pillars](3-question/question-pillars.md) | Pick sprint angles by emotional charge × white space. |
| | [question-hypothesis](3-question/question-hypothesis.md) | One bet, one variable, locked before the data. |
| | [question-sample-size](3-question/question-sample-size.md) | How many views a variant needs before a verdict. |
| Create | [create-angles](4-create/create-angles.md) | Six angle types, one per concept. |
| | [create-hook-types](4-create/create-hook-types.md) | Seven hook types with templates. |
| | [create-hook-tests](4-create/create-hook-tests.md) | Seven pass/fail tests every hook takes. |
| | [create-hook-killers](4-create/create-hook-killers.md) | Four ways a hook dies, each flag quoting the words that cause it. |
| | [create-script-budget](4-create/create-script-budget.md) | Words per second, beat timing, safe zones. |
| | [create-script-frameworks](4-create/create-script-frameworks.md) | Four script shapes and when to use each. |
| | [create-story-beats](4-create/create-story-beats.md) | Beats turn on "but" and "so"; write the last beat first. |
| | [create-storytime](4-create/create-storytime.md) | A voice tells a 20 to 30 s story; FeedMe is the punchline, the CTA is advice. |
| | [create-escalation](4-create/create-escalation.md) | Climb in steps from an exact first line, then turn on the hero's choice. |
| | [create-role-ending](4-create/create-role-ending.md) | One ending: the hero gets a new role, and FeedMe is the tool of that role. |
| | [create-formats](4-create/create-formats.md) | Three repeatable formats: talking object, "what happens if", listicle carousel. |
| | [create-shot-list](4-create/create-shot-list.md) | Lock the capture, light, cast, scene and food, then one prompt per shot. |
| | [create-shot-realism](4-create/create-shot-realism.md) | Write each shot so it looks filmed: one move, visible emotion, checks before money is spent. |
| | [create-lines](4-create/create-lines.md) | Campaign lines, end cards and caption openers people repeat. |
| | [create-language-qa](4-create/create-language-qa.md) | Banned phrases and punctuation, checked in code. |
| | [create-claims](4-create/create-claims.md) | Only verified features. No fake people, quotes or numbers. |
| | [create-ai-voice-facts](4-create/create-ai-voice-facts.md) | An AI character states facts, never its own experience. |
| Refine | [refine-iterate](5-refine/refine-iterate.md) | Iterate ×5: change one element, keep what won. |
| | [refine-fatigue](5-refine/refine-fatigue.md) | When a paid creative is tired, and what to do first. |
| | [refine-budget](5-refine/refine-budget.md) | Small, reversible, approved budget moves. |
| Connect | [connect-learnings](6-connect/connect-learnings.md) | Tags turn every test into evidence; closed sprints become notes. |
| | [connect-naming](6-connect/connect-naming.md) | Names and UTMs that join results back to the variant. |

Where each idea came from: [SOURCES.md](SOURCES.md). Notices for text copied under MIT: [LICENSES-THIRD-PARTY.md](LICENSES-THIRD-PARTY.md).

## How the engine uses the notes

- `engine/lib/playbook.js` reads this folder. Each note's `use:` field says which generation task gets it: `concepts`, `iterate`, `script` or `lines`.
- Every concept, script and line records the `playbook_version` it was written with, like `brand_version` for the Brand brain.
- The tag vocabularies (`angle_type`, `hook_type`, `awareness_stage`, the hook tests, the iteration elements) are defined in these notes and enforced in `playbook.js`. A test fails if the two drift apart.
- `engine/lib/learnings.js` turns tested variants into a "what works, by tag" table. That table goes into the next concept generation.

There are three sources of guidance, each with its own job:
- **The Brand brain** (in the engine) holds the identity: voice, red lines and codes, what FeedMe is.
- **This folder** holds the craft: how to make an idea work.
- **The ADC knowledge base** (in the backend, no page) holds principles from advertising books. The engine picks notes from it by relevance, and Claude cites them in `kb_refs`.

## How to add or change a note

1. One idea per note. If you need "and" in the title, it is two notes.
2. Write the rule first, then one FeedMe example, then why it works. Aim for under 250 words.
3. Fill the frontmatter: `id`, `title`, `stage`, `use` (empty if no engine task needs it), `links`, `source`.
4. Link related notes with `[[id]]`.
5. When a closed sprint contradicts a note, edit the note and link the learning that changed it ([[connect-learnings]]).
