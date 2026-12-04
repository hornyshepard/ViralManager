# Lexicon

Read `_common.md` first. From `textstats.json` (`ngrams`, `keyness_vs_competitors`, `emoji`, `hashtags`) and the corpus:
1. **Words and phrases they own**: high keyness vs competitors and used across channels. Quote 3 uses each.
2. **Names**: what they call their products, shops, staff, customers, the city, the morning, lunch, the character.
3. **Category words they avoid**: the words competitors use that this brand never or rarely uses (count in both).
   This list is as important as the first.
4. **Register**: plain vs fancy words, English loanwords in Dutch, slang, food words (how they describe taste, bread,
   coffee), adjectives they repeat and adjectives they never use.
5. **Emoji and hashtags**: which, how many per caption, where (end, start, inline), and which never.
Also write `$B/copy/lexicon.json`: {"signature": [...], "avoid": [...], "names": {...}, "formulas": []} (formulas
are filled by the formulas agent).
