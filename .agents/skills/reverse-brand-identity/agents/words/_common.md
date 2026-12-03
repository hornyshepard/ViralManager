# For every agent in reverse-brand-identity, words part

- You get: the brand name, `$B` (`research/<brand>/identity/`), `$C` and `$V` (both this skill's folder,
  `reverse-brand-identity`). Read `$V/reference/rules-schema.md` first.
- Work only from `$B/copy/corpus.jsonl`, `$B/copy/measure/*.json`, `$B/official.md`, the pieces' pictures when the
  context matters, and public pages. Never log in, pay, post, or ask the brand.
- **Never read units with `"holdout": true`**, unless your brief is the proof.
- Quote exactly, with the unit id. Keep spelling, capitals, emoji, line breaks.
- Count before you conclude: a share with its base ("23 of 41 captions"), split by surface and language when they
  differ. Their typos are accidents until they repeat.
- Speakers apart: the brand's plain voice, a character (for Lebkov: Mr. Lebkov), founders, staff. Customers'
  words are never the voice.
- Write only `$B/copy/rules.<your attribute>.jsonl` (ids `C-LEX-`, `C-SYN-`, `C-STR-`, `C-STA-`, `C-FOR-`,
  `C-THE-`, `C-SUR-`), each line in the shared rule shape: `rule`, `value`, `status`, `support`, `n`,
  `evidence` (unit ids, 3+ for decided), `counter`, `channels`, `era`, `why`, `why_source`. Add
  `$B/copy/notes.<attribute>.md` for what does not fit a rule yet.
- Precise, buildable rules only: not "friendly tone" but "calls the reader 'friend' in 31% of captions, never
  'customer' (0 of 212 units)".
- End with a 5-line report: rules by status, the 3 strongest, open questions.
