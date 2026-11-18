// Brand 1 (FeedMe) as a kit: data only. Every value is copied verbatim from the code that holds it today, with its source
// beside it (file:line, engine/lib). This file and its importer are the one place FeedMe words, euros, Amsterdam and the
// approvers' names may live. Imported by scripts/brand1-import.js, and at start by lib/brand-migrate.js (insert-missing).
export const BRAND1_KIT = {
  market: {
    country: 'NL',                       // brief; the TARGETS/links and the App Store country 'nl' (store-page.js:30)
    country_name: 'the Netherlands',     // brief; "FeedMe is in the Netherlands." (prompts/campaign.js:19)
    place: 'Amsterdam',                  // prompts/shared.js:6, kb-pick.js:24
    currency: 'EUR',                     // brief; the € of prompts/campaign.js:16
    locale: 'en-NL',                     // brief
    language: 'en',                      // brief
  },
  identity: {
    full_name: 'feedmeplzthanks',        // textcheck.js:160 FULL_NAME (comment), prompts/shared.js:6
    name_play: 'feed me plz, thanks',    // prompts/brand.js:31 BRAND_CODES[0]
    end_card: 'Stop scrolling. Just eat.',   // prompts/brand.js:31 BRAND_CODES[4]
    codes: ['the name play "feed me plz, thanks"', 'the swipe gesture', 'Surprise me', 'group ordering', 'the end card "Stop scrolling. Just eat."'],   // prompts/brand.js:31 BRAND_CODES
    mascot: {
      name: 'BLOB',                      // prompts/production.js:37-38 mascotLine
      look: 'The mascot BLOB is the main character: put it in the cast and in the shots.',   // prompts/production.js:37 mascotLine (true branch, without its leading newline)
    },
    name_forms: ['FeedMe', 'feedme', 'Feed Me'],   // textcheck.js:159 NAME_FORMS
  },
  words: {
    category: 'food delivery app',       // brief; prompts/radar-adapt.js:403 "FeedMe is a food delivery app"
    domain: 'food',                      // brief (no single literal in code)
    descriptor: 'swipe-based food delivery app',   // prompts/shared.js:6, prompts/radar-adapt.js:504
    pitch_kb: 'a food-delivery app in Amsterdam with swipe-to-choose and group ordering',   // kb-pick.js:24
    peers: 'another food delivery or restaurant app',   // prompts/brand.js:69
    competitor: 'delivery app',          // statics.js:345, ads.js:207 ("say \"delivery apps\"")
    competitors: 'delivery apps',        // statics.js:345, ads.js:207
    consumer_line: 'a consumer food app in the Netherlands',   // prompts/marketing.js:14
    ad_search: 'food delivery app order dinner sign up',   // ads.js queryOf
    competitor_names: ['uber eats', 'thuisbezorgd', 'just eat takeaway', 'just eat', 'takeaway.com', 'deliveroo', 'wolt', 'flink', 'getir', 'gorillas', 'picnic', 'foodora', 'glovo', 'doordash', 'grubhub'],   // ads.js COMPETITORS
    example_style: 'warm real photo, our pink, shot on a phone at night',   // parts.js direction box examples, as shipped
    example_copy: 'say the €10 voucher; or our words exactly: "dinner, decided"',
    example_strategy: 'students who cannot decide, sell group ordering, BOFU',
    competitor_codes: ['JET'],   // ads.js review: /\bJET\b/, case-sensitive
    claim_patterns: [   // ads.js CLAIMS, the delivery entries
      { pattern: '\\bfree deliver', label: 'free delivery' },
      { pattern: '\\b(fastest|quickest|in \\d+ ?min)', label: 'a delivery time' },
    ],
  },
  offer: {
    // prompts/campaign.js:15-20 OFFER_FACTS, minus the voucher sentence (that comes from vouchers below).
    verified_features: [
      { text: 'Group ordering: everyone in the group swipes, and the group gets one order.', checked: '2026-11-18' },   // campaign.js:17
      { text: 'Recommendations that adapt to you over time.', checked: '2026-11-18' },   // campaign.js:18
      { text: 'FeedMe is in the Netherlands.', checked: '2026-11-18' },   // campaign.js:19
    ],
    vouchers: {
      amounts: [5, 10, 15],              // prompts/shared.js:47 VOUCHERS (AD_VOUCHERS, shared.js:48, is the same list)
      // The sentence of campaign.js:16 after the amounts, verbatim.
      terms: 'depending on the ad. It appears as soon as someone creates an account in the app and can be activated at once. Each piece names only its own value, never "up to"; no minimum order or end date is claimed.',
    },
  },
  audience: {},                          // no code literal today: the audience lives in the rulebook's ICP section
  content: {
    // lib/db.js:328 TERRITORIES, verbatim. The code holds strings only: key and label are both the string, hint is empty.
    territories: [
      'Indecision: what do we eat?', 'Group chat chaos', '3am hunger', 'Student budget', 'Same 3 orders',
      'Food as mood / identity', 'Life in Amsterdam / NL', 'Exams and deadlines', 'Parties and after', 'Other',
    ].map(t => ({ key: t, label: t, hint: '' })),
    native_share: 0.9,                   // brief; the 90/10 rule, prompts/shared.js:36
  },
  goal: {
    primary: 'downloads',                // brief
    kpis: ['downloads', 'vouchers used', 'drop reservations'],   // prompts/campaign.js:26 KPIS
  },
  capabilities: { vouchers: true, tracked_links: true, downloads: true, drops: true, app_store: true },   // brief
  people: {
    approvers: ['Dumitru', 'Alina'],     // prompts/shared.js:8 ("When Dumitru or Alina ask")
    team_size: 2,                        // prompts/campaign.js:89 ("a team of two")
  },
  links: {
    utm_param: 'utm',                    // prompts/campaign.js:139 ("the drop page counts reservations by its ?utm= code"), drops.js:4
    // site and drop_page: no stored address today (links.js:29 TARGETS holds only the tracked-link pattern), so left empty.
  },
  store: {
    // app_store_url, ct_code: not a literal today (store-page.js:36 builds the URL from APP_ID; the ct code is per account,
    // campaign.js:139), so left empty.
  },
  ads: { formats: ['9:16', '4:5', '1:1'] },   // prompts/shared.js:52-56 AD_FORMATS ratios (ads.js:89)
  characters: [],                        // no character literal in code: they are files (ENGINE_CHARACTERS_DIR)
};
