# Tracking PR coverage and message pull-through on a near-zero budget

Research from free web sources, 2026-12-09. Each claim cites a source as [n] (list at the end). If a vendor page did not show a fact, it is marked **unverified**.

## 1. What to measure

The standard frame is AMEC's **Barcelona Principles 3.0** (2020). Principle 1 says goals come first. Principle 2 says to measure "outputs, outcomes, and potential impact". Principle 4 asks for both qualitative and quantitative analysis. Principle 5 says plainly "AVEs are not the value of communication." [1]
The **AMEC Integrated Evaluation Framework** is free and runs in steps: Objectives, Inputs, Activities, Outputs, Out-takes, Outcomes, Impact [3]. Coverage counts are *outputs*. Pull-through and sentiment are usually read as *out-takes/outcomes*. Sign-ups and traffic are *outcomes* [3][38].

| Metric | What it means | How to score it cheaply | Src |
|---|---|---|---|
| Mentions / volume | number of items that name the brand or campaign in a time window | count deduplicated URLs from feeds and APIs; GDELT has a "timeline volume" mode | [15] |
| Earned placements | stories that came from your outreach (subset of mentions) | tag each URL as pitched journalist or organic pickup | [4] |
| Share of voice | your mentions ÷ all mentions in the category × 100 | same query for 2-4 competitors. Brandwatch's example: 35 of 140 placements = 25% | [9][10] |
| **Message pull-through** | how far the intended key messages appear in coverage | score each placement 0-3, then rate = (placements scoring 2-3 ÷ relevant placements) × 100 | [4][5] |
| Sentiment / tone | positive, neutral or negative framing | GDELT returns tone per article; otherwise an LLM label | [15] |
| Outlet tier | how relevant and how large the outlet is | your own 3-level list (T1 = target titles). Practitioners narrow to "high-relevance, high-readership" outlets | [9][11] |
| Backlinks / referral traffic | links to your site, and visits that came from coverage | Google Search Console "Links" report (top linking sites and pages) + UTM tags / analytics referrers | [37] |
| Reach estimate | potential audience (UVM, followers) | vendor estimates only; treat as an *output*, never as impact | [3] |
| AVE (ad value equivalency) | coverage priced as if it were ads | **do not use.** AMEC rejects it as "a cost metric disguised as a value metric" | [1][2] |

**How practitioners define pull-through**
- It compares the messages you meant to send with what journalists actually printed. On AMW's view, ten stories that carry the message are worth more than a hundred that miss it [5].
- ContentGrip's 0-3 scale [4]:
  - 0: the brand appears but the message does not.
  - 1: the message is hinted at.
  - 2: the message is stated accurately.
  - 3: accurate, with proof and context.
  - A faithful paraphrase counts. Also rate prominence (headline, lead, quote or buried) and accuracy.
  - Write 1 primary and 2 supporting messages *before* outreach.
- Truescope's template sorts each message as **verbatim**, **paraphrase** (keeps your framing) or **lost** (reframed or contradicted). It needs 3-8 *concrete* messages: "net zero by 2040" works, "innovation" does not. Every verdict links back to its article [6].

## 2. Sources for finding coverage

| Source | Covers | Free limit | Paid price | Commercial OK? | URL |
|---|---|---|---|---|---|
| Google Alerts | web, news, blogs (Google index) | free; settings for frequency, source type, language, region | n/a | personal tool; ToS not checked (unverified) | [12] |
| Google News RSS search | Google News results as RSS (`news.google.com/rss/search?q=...&hl=en&gl=US&ceid=US:en`, supports `when:7d`, `site:`) | free, no key. **Undocumented** by Google; links go through a Google redirect | n/a | not stated (unverified) | [13][14] |
| GDELT DOC 2.0 API | global online news, 65 languages machine-translated, full-text search, tone, volume timelines; rolling 3 months, max 250 records per call | free, no key | n/a | **Yes**: "unlimited and unrestricted use", credit GDELT | [15][16] |
| NewsAPI.org | ~news sources, keyword search | Developer: 100 req/day, 24 h delay, 1 month back | Business $449/mo (250k req) | **No** on free: dev/test only, not even internal production | [17][18] |
| GNews | news search API | 100 req/day, 10 articles/request | €49.99/mo Essential | **No** on free (non-commercial) | [19] |
| Mediastack | news API | 100 calls/**month**, delayed | $24.99/mo Standard (10k calls) | **No** on free; yes on paid | [20] |
| Bing News Search API | was Microsoft's news API | **retired 11 Aug 2025** | replaced by "Grounding with Bing" in Azure AI Agents | n/a | [21] |
| Talkwalker Alerts | news, X, blogs, forums, websites; 22 languages | free; email, **RSS** or Slack; no cap stated | paid listening upsell | ToS not checked (unverified) | [22] |
| Mention.com | web + social listening | trial only, length not shown | "Starting at $" with no figure shown (unverified) | yes (paid) | [23] |
| Brand24 | web, news, blogs, podcasts, social | 14-day trial, no card | Individual $249/mo ($199 yearly), 3 keywords, 2k mentions | yes | [24] |
| Meltwater | enterprise media intelligence | none | not public; annual, 12-month minimum | yes | [25] |
| Cision | enterprise PR suite | none | not public; quote by form | yes | [26] |
| Muck Rack | journalist DB, monitoring, key-message reports, podcast monitoring (Standard+) | none | not public; Starter/Standard/Premier by quote | yes | [27] |
| CoverageBook | coverage reports from URLs | trial | Bronze $99/mo (100 clips) to Gold $599 | yes | [28] |
| Reddit Data API | posts and comments search | 100 QPM per OAuth client, **non-commercial only**; new clients need approval (third-party reports; official wiki blocked the fetch) | by contract; old 2023 figure $0.24/1k calls (unverified today) | **No** without a written agreement | [29] |
| Hacker News (Algolia) | HN stories and comments, `search` and `search_by_date` | free, no key, 10,000 req/hour per IP; ~1,000 hits per query | n/a | not stated (unverified) | [30] |
| YouTube Data API v3 | video titles, descriptions, comments | 10,000 units/day; `search.list` 1 unit but capped at 100 calls/day | quota raise by request | yes, under the YouTube API ToS (not re-checked) | [31] |
| Listen Notes API | podcast search incl. episode text, transcripts | 150 req/month | Pro $200/mo base (5k req) | yes, but "Powered by Listen Notes" logo required; no storing full responses on Free/Pro | [32] |
| Podcast Index API | open podcast index, `search/byterm` (feed titles) | free self-serve key + signed headers; no rate limit stated | n/a | open project; terms not read (unverified) | [33] |
| X (Twitter) API | posts | no free tier shown; pay-per-use credits | $0.005 per post read, 3M reads/cycle cap | yes (paid) | [34] |
| Common Crawl CC-NEWS | daily WARC dumps of news articles worldwide on S3 | free download | n/a | Common Crawl terms (not re-checked) | [35] |

**Terms to respect**
- Most free news APIs (NewsAPI, GNews, Mediastack) forbid commercial or production use [17][19][20].
- NewsAPI also bans republishing copyrighted material [18].
- Scraping article text for *private analysis* is a separate question for each site's ToS (unverified per site). Store the URL, the score and short snippets, not full text you redistribute.
- Listen Notes forbids pre-fetching and storing full responses on Free/Pro [32].

## 3. How to score pull-through cheaply

Pipeline (the same rules for article 1 and article 50 [4]):
1. **Brief:** before outreach, write 1 primary + 2-4 supporting messages as concrete claims (Truescope's rule [6]). Also write the brand terms and 2-4 competitor names (for share of voice).
2. **Collect** every 6-24 h:
   - GDELT `artlist` JSON (`https://api.gdeltproject.org/api/v2/doc/doc?query="brand"&mode=artlist&format=json&timespan=1d`) [15];
   - Google News RSS [13];
   - Google Alerts and Talkwalker Alerts by RSS/email [12][22];
   - HN Algolia [30], YouTube search [31], Podcast Index [33];
   - plus the 15 journalists' URLs, pasted in by hand.
   - Deduplicate by canonical URL.
3. **Fetch the text** of each URL (readability extraction). Keep the URL, title, outlet, date and author.
4. **Relevance gate:** keep only items that really mention the brand (string match, then LLM yes/no).
5. **Score each message × article:**
   - (a) **Embeddings:** split the article into sentences and take the max cosine similarity to each message. On Cloudflare Workers AI, `bge-small-en-v1.5` costs $0.020 per M tokens [36]. This is cheap recall, but it cannot judge accuracy.
   - (b) **LLM judge** on the top 3 candidate sentences. Return JSON {message_id, score 0-3, verbatim|paraphrase|lost, quote, prominence: headline|lead|quote|body, sentiment}. The 0-3 rubric is from [4]; the verbatim/paraphrase/lost labels are from [6].
   - Llama-3.1-8b on Workers AI costs $0.282 per M input tokens [36], and the first 10,000 Neurons/day are free [36].
6. **Roll up** per campaign: mentions, share of voice [9], pull-through rate [4], the split by tier, sentiment, and the backlinks/referrers from Search Console [37]. Save one strong, one partial and one miss example [4]. A person checks every "lost" verdict.

**How the vendors do it**
- **Muck Rack Key Messages report:** you enter each message as phrases or keywords next to a base term or Tracker. It shows how often each message appears, over time. Trackers per message can feed Share of Voice and Sentiment widgets [7][8]. This is search-style matching, not semantic scoring [7].
- **Truescope:** checks the presence and framing closeness of 3-8 messages. Verdicts are "landing strongly / partially / not landing", broken down by outlet, journalist and spokesperson, with a link to the source for each [6]. The method behind the classification is not disclosed [6].
- **Meltwater:** no page found that documents a dedicated pull-through feature. Its marketing talks about how key messages "land" via dashboards and its Mira AI assistant (**unverified** as a feature) [25].
- **CoverageBook:** builds reports from clip URLs. Its pricing page does not name its metrics (**unverified**) [28].

## 4. Recommended minimal stack (~0-20 USD/month)

| Layer | Tool | Cost/month |
|---|---|---|
| Discovery: news | GDELT DOC 2.0 (commercial use allowed) [16] + Google News RSS [13] | 0 |
| Discovery: alerts | Google Alerts + Talkwalker Alerts by RSS [12][22] | 0 |
| Discovery: community | HN Algolia [30], YouTube Data API (100 searches/day) [31], Podcast Index [33] | 0 |
| Manual | the ~15 journalists' articles pasted in; social posts found by hand (X/Reddit APIs are not free for commercial use [29][34]) | 0 |
| Text + scoring | fetch + readability; embeddings + 8B LLM judge on Workers AI (10k free Neurons/day) [36] | 0-5 |
| Impact | Google Search Console Links + UTM-tagged links / analytics referrers [37] | 0 |
| Storage + report | existing SQLite/app, one campaign report page | 0 |
| **Total** | | **~0-5 USD** |

- **Optional, within the 20 USD cap:** Mediastack Standard at $24.99 is the cheapest *commercial* news API, but it is slightly over the cap [20]. None of the free news APIs (NewsAPI, GNews, Mediastack Free) may be used in a commercial product [17][19][20]. So keep GDELT plus RSS as the backbone.
- **Skip:** AVE [1][2], Brand24 at ≥$199/mo [24], and Meltwater, Cision and Muck Rack, which are quote-only [25][26][27].
- **Gaps at 0 USD:** Instagram and TikTok mentions, paywalled print, and broadcast are not covered. Log them by hand or accept the gap.

## Sources (accessed 2026-12-09)
1. AMEC, Barcelona Principles 3.0: https://amecorg.com/barcelona-principles-3-0-translations/
2. AMEC, Say No to AVEs: https://amecorg.com/say-no-to-aves/
3. AMEC Integrated Evaluation Framework: https://amecorg.com/amecframework/
4. ContentGrip, Message pull-through: https://www.contentgrip.com/message-pull-through/
5. AMW Group glossary, Message Pull-Through: https://amworldgroup.com/glossary/pr/message-pull-through
6. Truescope, Key Message Tracking template: https://truescope.com/templates/report/key-message-tracking
7. Muck Rack help, Key Message reports: https://intercom.help/muck-rack/en/articles/8219216-key-message-reports
8. Muck Rack help, Ways to track key message pull-through: https://intercom.help/muck-rack/en/articles/10229959-ways-to-track-key-message-pull-through
9. Brandwatch, How to measure share of voice: https://www.brandwatch.com/blog/how-to-measure-share-of-voice/
10. Muck Rack, Essential Guide to Measurement (PDF): https://media.muckrack.com/documents/Muck_Rack_-_Essential_Guide_to_Measurement.pdf
11. PRNEWS, Explainer: share of voice: https://www.prnewsonline.com/explainer-share-of-voice/
12. Google Search Help, Create an alert: https://support.google.com/websearch/answer/4815696
13. NewsCatcher, Google News RSS search parameters: https://newscatcherapi.com/blog/google-news-rss-search-parameters-the-missing-documentaiton
14. Feeder, Google News RSS feeds: https://feeder.co/knowledge-base/rss-feed-creation/google-news-rss-feeds/
15. GDELT, DOC 2.0 API debuts: https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/
16. GDELT, About / terms of use: https://gdeltproject.org/about.html
17. NewsAPI pricing: https://newsapi.org/pricing
18. NewsAPI terms: https://newsapi.org/terms
19. GNews pricing: https://gnews.io/pricing
20. Mediastack pricing: https://mediastack.com/pricing
21. Microsoft, Bing Search APIs retiring: https://learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement
22. Talkwalker Alerts: https://www.talkwalker.com/alerts
23. Mention pricing: https://mention.com/en/pricing/
24. Brand24 prices: https://brand24.com/prices/
25. Meltwater pricing: https://www.meltwater.com/en/pricing
26. Cision pricing: https://www.cision.com/pricing/
27. Muck Rack pricing: https://muckrack.com/pricing
28. CoverageBook pricing: https://coveragebook.com/pricing
29. Reddit Data API Wiki (fetch blocked, 403): https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki ; third-party summary: https://data365.co/blog/reddit-api-pricing
30. HN Search API (Algolia): https://hn.algolia.com/api (rate limit via https://dev.to/odeeb/the-hacker-news-search-api-free-no-key-and-surprisingly-powerful-5e8l)
31. YouTube Data API quota costs: https://developers.google.com/youtube/v3/determine_quota_cost
32. Listen Notes API pricing: https://www.listennotes.com/api/pricing/
33. Podcast Index API docs: https://podcastindex-org.github.io/docs-api/ ; client README: https://cdn.jsdelivr.net/npm/podcast-index-api@2.0.0/README.md
34. X API pricing: https://docs.x.com/x-api/getting-started/pricing
35. Common Crawl, News dataset: https://commoncrawl.org/blog/news-dataset-available
36. Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
37. Google Search Console Links report: https://support.google.com/webmasters/answer/9049606
38. Everything-PR, PR measurement glossary: https://everything-pr.com/glossary/pr-measurement
