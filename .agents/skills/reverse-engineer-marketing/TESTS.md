# Test runs (the skill is improved run by run, not merged until the team likes the result)

## Run 1 · Toqi (toqi.life) · 1 Dec 2026

Output: `research/rem/toqi/` (selection.tsv, notes.md, profile.md, raw/). Part 1 reused Vetto scan 6 (staging, paid,
$0.06).

What happened:
- The scan's TikTok (@mytoqi), most Reddit threads and the X posts were strangers with the same name. No TikTok of the
  real Toqi; Instagram @toqi_ai behind a login; Reddit blocked in both browsers. The audience was readable only through
  313 Google Play reviews, 9 App Store reviews and 19 live Meta ads.
- Finding: the ads aim at working parents (12 of 19), the reviewers are WhatsApp-heavy young adults, students,
  one-person businesses and people who want a patient helper (2 of 313 parents; 1 of 169 after the parent ads began).
- Sections with no pictures of users (uniform, part of look) stayed "not seen".

Changed after this run:
- Step 2.0, check whose accounts they are, before reading.
- App reviews as a first source, `scripts/fetch_reviews.py` (Play per language, App Store per country, keeps the earlier
  file when the App Store feed answers empty).
- Closed doors (login, blocked sites) go to "what we do not know", never around them.
- The aimed-vs-showed-up gap is tested against time (reviews after the ads started).
- "$0" in the skill text was read as an argument placeholder and printed the brand name: prices are written in cents.

Open for the next run:
- A brand with real posts and comments (TikTok), to test the visual half (uniform, look, formats).
- Whether the team wants the page (the "Avatarurile LARP" look) every time or only on request.
