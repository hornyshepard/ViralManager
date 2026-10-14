---
name: method-tests
description: 12 Oct 2026 — method/TESTS.md's 16 tests live in Precedents as kind method_test (PR #125); TESTS.md is the only source; seed waits for a yes; strength only by a person
metadata:
  type: project
---

The content method (`method/`, PR #124, merged 12 Oct 2026) has 16 small tests (~$17 in all) where its sources disagree. PR #125 puts them in Precedents as kind `method_test` (value T01..T16), shown on the Brand brain's **Tests** group, with Record result (test card shape: tried / pieces / result / cost / next) and a strength menu with no default.

**Why:** wrong generations burn credits; a test only becomes a precedent when its card is written. Dumitru: money only with a yes; the account was topped up on 13 Oct, tests were not run before.

**How to apply:**
- TESTS.md is the one source of truth (parser by column names); no tests.json copy.
- Seed (`npm run method:tests`) writes 16 rows: on live only after Dumitru's yes (my sheet: a new precedent in the brand brain needs a yes). The page works without it.
- A new test row starts Open ("Untried"), never Experiment; Vetto never sets a strength.
- Adding a Brand brain group: keep it after "How we grow" — `brand-read.test.js` asserts the first 8 group names.
- Note links go to my read-only `/brand/method/:id`; vetto-production may add `GET /api/method/note/:id` later.
Related: [[precedents-not-rules]], [[brand-brain-b]].
