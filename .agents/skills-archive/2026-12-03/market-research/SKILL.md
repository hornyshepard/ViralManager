---
name: market-research
description: Research a brand's market and competitors for a Vetto test, with a source behind every finding - who the competitors are (found, then ticked or vetoed by the team), what each sells, at what price, with what message and which ads keep running, what people say about the category in their own words (Reddit, reviews), how much demand there is and when, and what nobody covers yet. The method for the research stage of the vetto-tests loop; it saves in that stage's shape. Use whenever Dumitru or Alina ask for market or competitor research, e.g. "fă research-ul", "cine sunt concurenții", "ce prețuri au", "ce zic oamenii despre", "cât se caută", "cercetare de piață", "analiza concurenței", "ce reclame au ăia", or when the research stage of a test is next, even if they do not say "research".
---

# Market research

> **Vetto note.** Written 26 Nov 2026 for the three tests (Hongry Royalty shop, the affiliate brand, Nine of Cups
> Start Plus), all judged on ROAS. Built from what held up in six repos read that day: the competitor steps of
> [phuryn/pm-skills](https://github.com/phuryn/pm-skills) (MIT, © 2026 Pawel Huryn), the competitor sheet, narrow
> questions and honesty rules of [ALucek/deep-competitive-analyst](https://github.com/ALucek/deep-competitive-analyst)
> (Apache-2.0), the community method of [dialog-tools/reddit-research-mcp](https://github.com/dialog-tools/reddit-research-mcp)
> (MIT), the demand-by-country idea of [akvise/trends-checker](https://github.com/akvise/trends-checker) (MIT), and REM's
> evidence rules (`engine/vendor/rem/harness/guardrails.md`). No code was taken from any of them.
> House rules beat this skill: the team decides and can always veto; show the cost and wait for a yes before any paid
> call; talk to the team in plain Romanian, save in English; the plan and its decisions are on the private artifact
> "Piață și concurenți" (https://claude.ai/artifact/2mZMrzZr1VyENTW7CJBTN3).

The job: give the profile stage, and then the ads, what they need to win on ROAS. Not a report to read. Every
research ends in two things the next stages use: **openings** (what the category wants and nobody gives it well) and
**ad messages that keep running** (the mechanisms we may borrow, never the words).

## 0. Where it runs

Inside the `vetto-tests` loop, as the `research` stage: `vetto_test_file`, then `vetto_method research` (its asks,
rules and shape are the contract; this skill is how to meet them), then this, then `vetto_save_stage research`, then
the team's word with `vetto_decide`. Without the Vetto MCP (no brand or key yet), do the same work and keep it in a
file under `research/<brand>/` until it can be saved; say so plainly.

## 1. Scope and budget, before any search

1. Read what Vetto already knows: the onboarding answers (`vetto_brands`), the latest brand scan (`vetto_scan`), the
   approved stages, what the team said no to before (in the method).
2. Pick the scope from the stage's list (brand, market, competitors, product, service, niche): only what this test
   needs, and say why in one line (`why_scope`). Starting points:

| Test | Scope that usually matters | The question research answers |
|---|---|---|
| Shop, fake door (Hongry Royalty) | competitors, market, product | Who already sells this kind of merch to this crowd, at what price, with which ads that keep running, and what buyers love or hate about them? |
| Affiliate | product, market, competitors | Which product to send people to (demand, price, commission, reviews), and who else already promotes it and how? |
| Paid app (Nine of Cups, Start Plus) | competitors, market, niche | Which apps people use today, what is free and what is paid, at what price, and what users complain about? |

3. Ask the method's questions the person has not answered, a few at a time. Always ask first: **which competitors do
   you already know?** Their list comes before any search.
4. Estimate the cost of the whole stage (table in section 9), run `vetto_spend_check`, tell the person the estimate
   and the month after it, and wait for a yes before anything paid. The free parts can start at once.

## 2. The brand itself (baseline)

The brand scan is the baseline: what the brand already does, where, and what could not be seen. If there is no scan
or it is old, `vetto_scan_start` (free part at once; `paid: true` only after a yes). If the scan found strangers
(a founder, a channel that is not theirs), ask the person to veto them (`vetto_scan_mark`, then `vetto_scan_update`)
before using it. Findings for `brand` cite the scan id and the evidence id.

## 3. Find the competitors (the long list, then the team's pick)

No tool finds competitors alone, so use several and keep where each came from:

- **The owner's list** (asked in step 1). Always first.
- **Web search**: "<category> alternatives", "best <category> <country>", "<known competitor> vs", "like <known
  competitor> but". Two or three queries, not twenty.
- **Spyglass** `getAccounts` with `query` = the category in plain words ("scented candles", "tarot reading app",
  "funny food t-shirts"): brands that advertise in it. Check each summary before trusting the id.
- **Apps**: the App Store search, free and public:
  `https://itunes.apple.com/search?term=<words>&entity=software&country=<nl|us|gb>&limit=25` (name, price, rating
  count, seller). Rating count is a rough size signal.
- **Shops and affiliate products**: the category's best-seller pages (Amazon, Etsy, bol.com) found by web search; the
  products people buy instead.

Sort the long list (at most 10) into three kinds and say which:
- **direct**: sells the same thing to the same people;
- **indirect**: different product, same need;
- **substitute**: what people do instead (a free YouTube tarot reading, a meme page, no purchase at all).

Show the list with one line each (what it is, why it is a competitor, where it was found) and ask the person to tick
or veto. Keep 3 to 5 for the sheets. A veto is recorded with its reason in the saved stage (`notes`), never argued.

## 4. One sheet per competitor (equal depth for each)

For every competitor the person kept, answer the same narrow questions, each with at most ~5 searches or reads, and
stop at the limit: a gap is written down as unknown, not chased.

| Field | How to get it |
|---|---|
| `name`, `url`, `kind` | from step 3 |
| `positioning` | their own headline and tagline, word for word, with the page |
| `audience` | who their site, ads and posts talk to (Likely, with what it rests on) |
| `offer` | what they sell, the entry offer (free tier, trial, discount, bundle, free shipping) |
| `price` | the real numbers with currency and the date seen: the pricing page; an app's in-app purchases (App Store page); a Shopify shop's public catalogue `https://<shop>/products.json?limit=250` (price and variants per product; not every shop is on Shopify) |
| `message` | the line they repeat most (site hero, ad headline), word for word |
| `ads` | Spyglass `getMedia` / `getBrandCampaigns` for the account: the ads, with links. **Longest-running first**: an ad that keeps running is the best public sign it pays. Ad samples are partial: say "in the sample" |
| `channels` | from a REM scan of their site (below): pixels, socials, SEO pages, app stores |
| `praise`, `complaints` | reviews: App Store (`https://itunes.apple.com/<country>/rss/customerreviews/id=<app id>/sortby=mostrecent/json`), Trustpilot, Amazon, Etsy, Reddit. 1-3 star reviews are where the openings are; quote them exactly with the link |
| `recent_changes` | what changed in the last months (new product, price, message), if the sources show it |

**REM on a competitor's site**, until Vetto can scan competitors itself (step 3 of the plan): on the Mac, from the
main checkout, free part only:

```bash
node external/reverse-engineer-marketing/dist/cli.js <competitor url> --no-ai --json --only website,seo,history,apps -q > research/<brand>/rem-<domain>.json
```

The paid areas (ad libraries, social numbers, Reddit) need the Scrape Creators key and cost credits: ask first, then
add `paid,social` to `--only`. Cite REM items as `rem:<domain>:<evidence id>`.

## 5. The market's own words (voice)

What people say about the category, not about us. This is where messages and segments come from.

1. **Find 3-8 communities**: web search `site:reddit.com <category words>`, the subreddits named in the results, plus
   ones you propose and then check (size and recent activity on the subreddit page). Drop the generic ones (funny,
   pics, memes, news) unless the test is about them.
2. **Read the threads that have a discussion**: top posts of the year with 10+ comments; read the comments, not only
   the title. At most ~20 threads a brand.
3. **Add the reviews** gathered in step 4 (competitors' 1-3 and 5 star reviews).
4. **Write each finding** as: the finding in one line; 1-3 exact quotes, each with its link, votes and date; a
   **consensus** label: `strong` (many people, many threads, little pushback), `moderate`, `split` (people disagree),
   `emerging` (few but recent). Note deleted or removed content as such. Never paraphrase a quote, never make one up.
5. Pull out separately: **desires** (what they want), **pains** (what annoys them, including about competitors),
   **objections** (why they do not buy), **their words** (how they name the thing, slang), **cringe** (what they mock).

## 6. Demand and season

How much the thing is searched, where and when: it decides the country and the weeks for the ad money.

- A paid search-volume source in Vetto is step 4 of the plan (not built). Until then, no number is invented.
- Free signals to use, each with its source: App Store rating counts and chart positions, Amazon best-seller rank and
  review counts, the number of Spyglass advertisers in the category, Reddit activity.
- Google Trends cannot be read from here: give the person the exact link to check by hand and write the result as
  unknown until they do, e.g. `https://trends.google.com/trends/explore?date=today%2012-m&geo=NL&q=tarot%20app,tarot%20reading`
  (up to 5 terms, the test's country, 12 months; for shops add `&gprop=froogle` for Shopping).
- Season: say what the sources show (a Q4 gift peak, a January gym peak) and what it means for the test's dates.

## 7. Openings

Put the findings side by side (us and the 3-5 competitors) and write the openings: a desire or pain that came up in
the voice with `strong` or `moderate` consensus, that no competitor answers well in its offer, price or message.
Each opening names the voice finding and the competitor sheets it rests on. 2-5 openings, no more. These are the
bridge to the profile stage; they are not yet messages.

## 8. Save it in the stage's shape

`vetto_save_stage research` with:

- `summary`: two or three plain lines (what was looked at, the 2-3 things that matter most).
- `body` (the shape the method gives; the extra keys after `unknowns` are kept by Vetto and read by the profile stage):

```json
{
  "scope": ["competitors", "market", "product"],
  "why_scope": "…",
  "findings": {
    "competitors": [{ "text": "…", "source": "https://…" }],
    "market": [{ "text": "…", "source": "https://…", "kind": "voice|demand|price|season", "consensus": "strong" }],
    "product": [{ "text": "…", "source": "…" }]
  },
  "competitors": [{ "name": "…", "url": "…", "kind": "direct|indirect|substitute", "offer": "…", "price": "€24 tee, €4.95 shipping (seen 26 Nov 2026)",
    "message": "…", "positioning": "…", "audience": "…", "ads": ["https://…"], "channels": "…", "praise": ["…"], "complaints": ["…"], "recent_changes": "…" }],
  "ad_messages": [{ "brand": "…", "text": "exact words", "source": "https://…", "running_since": "2026-08-01" }],
  "unknowns": [{ "what": "…", "why": "…", "check": "https://… (how to check by hand)" }],
  "voice": [{ "finding": "…", "type": "desire|pain|objection|words|cringe", "consensus": "strong", "quotes": [{ "text": "…", "source": "https://…", "votes": 312, "date": "2026-09-14" }] }],
  "demand": [{ "signal": "…", "country": "NL", "source": "…" }],
  "openings": [{ "opening": "…", "rests_on": ["voice[0]", "competitors[1].complaints"] }],
  "vetoed_competitors": [{ "name": "…", "reason": "the person's words" }]
}
```

- Vetto keeps a body up to 200 KB: quotes and links, not whole pages or REM bundles (those stay in
  `research/<brand>/`, cited by file name).
- `sources`: every link used, once. `notes`: the ADC ids from the method that were used. `cost_usd`: what this
  version cost (paid scans, credits), also sent with `vetto_cost`.
- Then show the person the summary, the competitors table and the openings, and what Vetto says is `missing`. Ask
  "e bine așa?" and record their word with `vetto_decide` (a veto keeps its reason; the next version answers it).

## 9. Costs

| Part | Cost | Ask first? |
|---|---|---|
| Web search, Spyglass, App Store search and reviews, Shopify catalogues, Reddit pages | no Vetto money (the chat's own) | no |
| Brand scan, free part | free | no |
| Brand scan, paid part (through treg) | about $0.05-0.10 | yes |
| REM on a competitor, paid areas (Scrape Creators credits) | about 25-50 credits | yes |
| A whole research for one brand | aim under $3 (the plan's cap) | yes, with the estimate |

## Evidence rules (from REM, non-negotiable)

- **Observation**: seen directly (a price, an ad, a review). Cite it.
- **Derivation**: counted from observations (median price, share of 1-star reviews about shipping). Cite what it was
  counted from.
- **Inference**: your reading. Start it with "Likely" and cite what it rests on.
- **Unknown**: not checked or not visible. Never "they don't do it". Put it in `unknowns` with how to check by hand.
- Never invent numbers, prices, ad copy, reviews, sales, spend or results. Ad spend is not public: talk about how
  long ads run and how many there are, never dollars.
- Quote competitors' words exactly; they are evidence. They never become our words (the profile stage borrows the
  mechanism, never the copy).
- Equal depth for every competitor kept; if one got less, say so.
- Date every price and count: the web changes.

## Never

- Start a paid call without the person's yes on the estimate.
- Present a guess as found, or keep a finding without its source.
- Chase a gap past the search limit: write it as unknown with the manual check.
- Keep a competitor the person vetoed, or argue with the veto.
- Write the profile here (segments, positioning, messages): that is the `audience-profile` skill, after research is
  approved.
