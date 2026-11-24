// Brand 1 (FeedMe) as a kit: data only. Every value is copied verbatim from the code that holds it today, with its source
// beside it (file:line, engine/lib). This file and its importer are the one place FeedMe words, euros, Amsterdam and the
// approvers' names may live. Imported by scripts/brand1-import.js, and at start by lib/brand-migrate.js (insert-missing).
// Chart labels (public/r16/spaces/lens.js:25 SHORT); a territory not listed has none.
const TERRITORY_SHORT = { 'Indecision: what do we eat?': 'What do we eat?', 'Food as mood / identity': 'Food as mood', 'Life in Amsterdam / NL': 'Amsterdam', 'Exams and deadlines': 'Exams' };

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
      sheet: 'blob-sheet.png',           // brandbook.js:65 MASCOT.sheet (file name; it lives in production/hypit/assets/)
      in_book: false,                    // brandbook.js:65 MASCOT.inBook
      shot_look: "the FeedMe mascot, on-model from its reference sheet",   // shots.js:14 MASCOT_LOOK
      draw: "The character is BLOB, exactly as drawn on its reference sheet, a small bald featureless doodle with an enormous nearly round head, no neck, a narrow bean-shaped torso, noodle arms and legs without joints and soft mitten hands. Its body is filled flat off-white with no shading and outlined in one sketchy, slightly broken charcoal-black line; its eyes are large solid black almonds. BLOB stays a flat 2D drawing living inside the real photographed place, like a doodle come alive, and the place around it stays realistic and true to life, not illustrated or painted.",   // hypit-source.js:62 MASCOT_LOOK
      motion: "BLOB moves like a flat drawing; the background stays realistic and true to life, not illustrated or painted.",   // shots.js:151
      sheet_role: "Attached image {n} is BLOB's reference sheet, one single character shown in 12 poses. Use only the drawing and draw exactly one BLOB; do not copy the sheet's props, symbols or grey background.",   // pictures.js:117 ROLES.sheet, {n} is the image number
    },
    name_forms: ['FeedMe', 'feedme', 'Feed Me'],   // textcheck.js:159 NAME_FORMS
    name_tails: ['plz', 'pls', 'plzthanks', 'plsthanks', 'please'],   // textcheck.js nameMentions tail, the old regex pl[sz](?:thanks)?|please
    everyday_name: "Feed Me",   // brandbook.js:61 NAME.everyday
    site: "feedmeplzthanks.com",   // brandbook.js:61 NAME.site
    default_tags: ['#FeedMe', '#FoodHumor'],   // routes/sprints.js:312 (the caption fallback's tag line)
    pronounce: [   // voice.js:60 PRONOUNCE, in order
      { word: "feedme", say: "Feed Me" },
      { word: "plz", say: "please" },
      { word: "feedmeplzthanks", say: "feed me please thanks" },
      { word: "feedmeplzthanks.com", say: "feed me please thanks dot com" },
    ],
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
    own_words: ['feedme', 'feedmeplzthank', 'swipe', 'order', 'ordering', 'food', 'app', 'delivery', 'dish', 'dinner', 'lunch', 'eat', 'hungry', 'meal', 'group', 'voucher', 'deal', 'offer', 'menu', 'restaurant'],   // originality.js:30 OURS
    common_caps: ['app', 'apps', 'food', 'delivery', 'dinner', 'lunch', 'breakfast', 'order', 'orders', 'restaurant', 'restaurants', 'voucher', 'vouchers', 'group', 'student', 'students', 'menu', 'menus', 'dish', 'dishes', 'meal', 'meals', 'swipe'],   // textcheck.js:104 COMMON_CAPS, the domain words only (the generic English words stay in code)
    competitor_names: ['uber eats', 'thuisbezorgd', 'just eat takeaway', 'just eat', 'takeaway.com', 'deliveroo', 'wolt', 'flink', 'getir', 'gorillas', 'picnic', 'foodora', 'glovo', 'doordash', 'grubhub'],   // ads.js COMPETITORS
    example_style: 'warm real photo, our pink, shot on a phone at night',   // parts.js direction box examples, as shipped
    example_copy: 'say the €10 voucher; or our words exactly: "dinner, decided"',
    example_strategy: 'students who cannot decide, sell group ordering, BOFU',
    example_brief: 'Next FMPT2 ad: group ordering for students who never agree on dinner. One voucher test at most.',   // routes/marketing.js /studio/hooks brief placeholder, as shipped
    panel_who: 'student',   // routes/vetto.js glossary Gate 2: "A student panel votes..."
    panel_note: 'Students from the UvA association.',   // routes/gates.js /gates/panel, first sentence of the panel note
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
    ].map(t => ({ key: t, label: t, hint: '', ...(TERRITORY_SHORT[t] && { short: TERRITORY_SHORT[t] }) })),
    native_share: 0.9,                   // brief; the 90/10 rule, prompts/shared.js:36
    daily_options: 0,                    // no daily set
  },
  hard_rules: { ai_people: 'when_asked', safety: [] },
  goal: {
    primary: 'downloads',                // brief
    kpis: ['downloads', 'vouchers used', 'drop reservations'],   // prompts/campaign.js:26 KPIS
    // downloads.js:16 GOAL (value, from, until), next.js:286 GOALS.downloads (label, unit), campaigns.js:359 (room: "<name> app downloads")
    target: { metric: 'downloads', label: 'FeedMe downloads', room: 'FeedMe app downloads', unit: 'downloads', value: 1500, from: '2026-10-01', until: '2026-10-31' },
  },
  capabilities: { vouchers: true, tracked_links: true, downloads: true, drops: true, app_store: true, analytics: true },   // brief
  people: {
    approvers: ['Dumitru', 'Alina'],     // prompts/shared.js:8 ("When Dumitru or Alina ask")
    team_size: 2,                        // prompts/campaign.js:89 ("a team of two")
  },
  links: {
    utm_param: 'utm',                    // prompts/campaign.js:139 ("the drop page counts reservations by its ?utm= code"), drops.js:4
    // site and drop_page: no stored address today (links.js:29 TARGETS holds only the tracked-link pattern), so left empty.
    target: 'https://feedmeplzthanks.com/link?pt=128879087&ct={code}',   // links.js:29 TARGETS[1]
  },
  store: {
    // app_store_url, ct_code: not a literal today (store-page.js:36 builds the URL from APP_ID; the ct code is per account,
    // campaign.js:139), so left empty.
    app_id: '6778014184',                // store-page.js:17 APP_ID (the code default)
    country: 'nl',                       // store-page.js:18 COUNTRY (the code default)
    lang: 'en-GB',                       // store-page.js:36 pageUrl (?l=en-GB)
  },
  ads: {
    formats: ['9:16', '4:5', '1:1'],     // prompts/shared.js:52-56 AD_FORMATS ratios (ads.js:89)
    advertisers: [   // tiktok-ads.js:36 ACCOUNT.advertisers, in order
      { id: '7648912074717872129', name: 'Feedme0608' },
      { id: '7677533817220186113', name: 'MIH AI BV' },
    ],
    bc: '7677533796392271888',           // tiktok-ads.js:37 ACCOUNT.bc (the code default)
    app: '7690876184833474612',          // tiktok-ads.js:38 ACCOUNT.app (the code default)
    geo_ids: ['2750405'],                // tiktok-ads.js:39 ACCOUNT.netherlands
    identities: [   // tiktok-ads.js:41-42 ACCOUNT.identities, in order
      { handle: 'feedmeplzthanks', id: '7b83c261-b4fb-53db-bb27-2fa0de22898f' },
      { handle: 'plsfeedmefirst', id: 'b1f11ba8-7345-57cf-b319-ae0e4ab81a8f' },
      { handle: 'weareextremelyhongry', id: '8400189e-8dfc-5711-a885-886261832515' },
    ],
    min_daily: 20,                       // tiktok-ads.js:29 MIN_DAILY
    daily: 25, days: 7, cap: 400,        // tiktok-ads.js:45 DEFAULTS (the code defaults)
    landing: 'tracked link: feedmeplzthanks.com/link?pt=…&ct=…',   // tiktok-ads.js:75 OBJECTIVES.traffic landing_page_url slot
  },
  look: {
    colours: [   // brandbook.js:17-20 COLOURS, in order. role: the book's p. 8-9 grouping; note: brandbook.js:84 kitText; look: pictures.js:101-102
      { name: "cream", hex: "#FCF1D4", role: "ground", note: "the ground", look: "warm cream" },
      { name: "ink", hex: "#16100C", role: "structure", note: "the structure", look: "deep ink brown" },
      { name: "pink", hex: "#FF2F89", role: "impulse", note: "the impulse: where to go next", look: "bright pink" },
      { name: "paper", hex: "#FFFFF6", role: "lift", note: "", look: "" },
      { name: "butter", hex: "#F6E7C3", role: "accent", note: "", look: "" },
      { name: "yellow", hex: "#FFE22D", role: "accent", note: "", look: "" },
      { name: "mint", hex: "#6ED274", role: "accent", note: "", look: "" },
      { name: "sky", hex: "#4BC6FA", role: "accent", note: "", look: "" },
      { name: "orange", hex: "#FF9A38", role: "accent", note: "", look: "" },
      { name: "lilac", hex: "#C2A3FA", role: "accent", note: "", look: "" },
      { name: "tagRed", hex: "#CD2622", role: "accent", note: "", look: "" },
    ],
    fonts: {   // brandbook.js:29-33 FONTS
      display: { family: "Lilita One", file: "LilitaOne-Regular.ttf" },
      reading: { family: "Onest", file: "Onest-Variable.ttf" },
      reading_bold: { family: "Onest", file: "Onest-Bold.ttf" },
    },
    logo: {   // brandbook.js:23 FACE; the files stay in engine/public/feedme/
      dir: 'feedme', face: 'face.svg', app_icon: 'app-icon.png',
      ink: "#010101", accent: "#FF5087", ratio: 88.05 / 61.35,
      alt: 'The Feed Me face',            // routes/brand.js:569
      noun: 'face', shows: 'one open eye, one wink, a smile and a pink tongue', accent_name: 'tongue',   // brandbook.js kitText, the face line
    },
    uploaded: false,                     // brief: the logo and fonts stay in engine/public/feedme/ and public/fonts
  },
  book: {
    source: "FeedMe brand book (feedmeplzthanks.com/kitchen/pantry/print.html, printed 5 Oct 2026)",   // brandbook.js:16 SOURCE
    pages: { colours: '8-9', typefaces: '10-11', face: '5', name: '2' },   // brandbook.js kitText (:113-116) page references
    chapters: [   // brandbook.js:68-82 CHAPTERS, verbatim
      { title: "The promise", pages: "1, 32-33", text: "An appetite, not an assignment. You are hungry; you do not need another thing to figure out. Feed Me takes your mood, your taste and who is eating, and turns them into a pick worth getting excited about. It shortens the route from \"I'm hungry\" to a meal you want: the recommendation is a head start, and the menu, the details and the ways to change the order stay within reach. Our job: fewer steps, with the choice still yours. Three principles: have a point of view (lead with the pick, give it space, let one idea carry the composition); make it feel human (a wink, a warm question, a satisfying press); keep the choice open." },
      { title: "The name", pages: "2", text: "Hungry, with manners. The everyday name is Feed Me: in conversation, in navigation and in the wordmark. The full name is feedmeplzthanks: one word, all lowercase, always spelled with \"plz\", joined, with no spaces or punctuation. \"plzthanks\" gives it the ease of a text to a friend: hungry, a little cheeky and grateful in advance. The site is feedmeplzthanks.com." },
      { title: "The tagline", pages: "2, 4", text: "\"Stop scrolling. Just eat.\" is the promise, exactly as written: the same words, in the same order, with both full stops; line breaks can follow the format. It stays the same on the cover, in campaigns and in the footer; product prompts can vary with the task." },
      { title: "Voice", pages: "3-4, 28", text: "Say less. Mean it. Warm enough to care, sure enough to choose. Speak plainly, ask like a person, and keep the joke out of the way when someone needs help. Sentence case, short sentences and familiar words; button labels start with an action. Around payment, addresses, allergies and account changes, clarity comes first. The app's own lines: \"Hungry? We can fix that.\", \"Anything off the table?\", \"Picking your one.\", \"No dinner yet. Something went sideways.\" Product lets the food lead; marketing turns up the personality." },
      { title: "The face", pages: "5-7, 36", text: "A wink says plenty. The face is the brand's signature: one open eye, one wink, a smile and a pink tongue (ink #010101, tongue pink #FF5087). One face, two roles: the free-standing face signs the brand (the ground shows through), and the app icon puts it on a cream square on the home screen. The book asks for the original artwork, scaled as one piece, with room around it, never redrawn or lettered inside a generated picture. In motion it winks once, then rests. On wood or steel, the wink, smile and tongue are engraved." },
      { title: "Colours", pages: "8-9, 30", text: "Paper. Ink. A little impulse. Cream #FCF1D4 is the ground, ink #16100C the structure, pink #FF2F89 the impulse that says where to go next, paper #FFFFF6 the lift. The accents for tags and stickers: butter #F6E7C3, yellow #FFE22D, mint #6ED274, sky #4BC6FA, orange #FF9A38, lilac #C2A3FA, tag red #CD2622, mixed for variety; a colour does not stand for a cuisine or a craving. On the recommendation card, yellow marks the arrival time and pink the reason for the pick." },
      { title: "Typefaces", pages: "10-14", text: "Big appetite. Small talk. Lilita One (display, regular 400) brings the confidence: headlines, dish names, totals and counts, short statements with tight line spacing. Onest (reading, variable 100-900) makes the conversation easy: 500 for text, bolder weights for prices and key details, and labels in bold uppercase with a little tracking. The wordmark is \"Feed Me\" in Lilita One beside the face." },
      { title: "Layout", pages: "13-14, 25-26, 28", text: "Give the idea the floor: the thing to remember is the loudest thing on the page, the details are aligned, and it is signed Feed Me. The proposed campaign construction: one inset of 6% of the shorter side; the face and \"Feed Me\" at the top; the headline in Lilita One; the details in Onest; the name and the promise at the bottom. Marketing turns up the personality (bigger type, confident crops, a little tilt); product layouts stay straight. What can be pressed is raised (ink outline, hard offset shadow); information stays flat. Corners: 30 pt on deck cards, 24 pt on cards, 16 pt on controls." },
      { title: "Capsules and illustration", pages: "15-19, 41", text: "A craving with a body: a food name in Lilita One, a food illustration, a bold accent fill, an ink outline and a hard offset depth (56 pt high, a 21 pt label, 34 pt artwork, a 2 pt outline and 5 pt of depth). The app's cravings include Comfort food, Sushi, Munchies, Something light, Fresh & green, Indian, Turkish and Surprise me. In the app a tag is an action; as a sticker it is a souvenir of it. The original library holds 124 food illustrations (19 with motion), household pictures for partner, kid, guest and friend, and simple ink icons." },
      { title: "Imagery", pages: "21-24, 36-37", text: "Let the meal be the meal. Dish imagery answers \"what am I getting?\"; lifestyle imagery answers \"what does this make possible?\". In a recommendation, keep the dish, the portion and useful context, and keep generated imagery identified. In a campaign, the book looks for the human moment: a phone put down, a plate passed across, warm available light, ordinary surroundings. At the crop, leave room for hands and the plate's edge; never retouch a meal into a different promise. Its key art, \"Phone down, dinner on\", shows the phone face down, the meal arrived and someone passing a plate." },
      { title: "Merch", pages: "38-41", text: "Made to keep, made to use. The everyday tee: ecru cotton, a small wink on the chest, a back signature in Lilita One and Onest, a matte screen print in ink and tongue pink. Chopsticks: the name and the wink engraved into the upper shaft. Bottle opener: brushed steel with the wink recessed into the handle. Stickers: the app's capsules as one die-cut object. The book's merch pictures are generated studies, not samples." },
      { title: "The app, in its captures", pages: "28-35", text: "The book shows iOS captures: a warm welcome, a confident pick, room for everyone at the table, a household (partner, kid, guest, friend) and preferences (\"Anything off the table?\"). The recommendation card reads in one order: the food photo, a yellow arrival badge, a Menu chip, the dish name, the restaurant, a pink why-line, a dashed divider, and the total with its fee note. Left skips; right continues to review; the menu stays one tap away. The prices in the captures are examples. What an ad may claim is still decided by the rulebook's Offer sections." },
    ],
    name_rule: 'one word, lowercase, with "plz"',   // brandbook.js:117 kitText
    colour_rule: 'A colour does not stand for a cuisine or a craving.',   // routes/brand.js book page, Colours card
    type_samples: { display: 'Big appetite.', reading: 'Small talk.' },   // routes/brand.js book page, Typefaces card
  },
  files: { characters: 'characters' },   // characters.js:24 dir() (system/characters)
  characters: [   // public/r16/spaces/core.js:177 (the Characters card): name, look and portrait; the role is the brand's own wording
    { name: 'Fred May', role: '', look: 'The PS2 look', tag: 'PS2 look', image: 'fred-may.jpg' },
    { name: 'Frank Mey', role: '', look: 'The realistic look', tag: 'real look', image: 'frank-mey.jpg' },
  ],
};

// Brand 1's first rulebook, moved here from lib/db.js (PR4), which imports it.
// The team decides and always has a veto (5 Oct 2026): the machine warns, it never forbids. Three rows were
// seeded as fixed red lines, went into every prompt, and on 4 Oct made the adaptation chat refuse a clip the team asked
// for. They are cautions now: [the seed's red line, the caution that replaces it].
export const CAUTIONS = [
  ['No footage or audio from other creators. We keep the mechanism and remake it original.',
    'Reusing another creator\'s footage or audio: check the rights first. The team decides.'],
  ['We never present an AI-generated person as a real customer.',
    'An AI-generated person shown as a real customer can mislead viewers. The team decides.'],
  ['Realistic AI content gets the TikTok AI label.',
    'TikTok asks for its AI label on realistic AI content. The team decides.'],
];
export const SEED_RULES = [
  ['Trait 1', 'We are ___, not ___.', '', '', 'to fill'],
  ['Trait 2', 'We are ___, not ___.', '', '', 'to fill'],
  ['Trait 3', 'We are ___, not ___.', '', '', 'to fill'],
  ['Voice', 'How we talk: length, language, slang, emoji.', '', '', 'to fill'],
  ['Humour', 'What we laugh at: situations, ourselves, chaos?', '', '', 'to fill'],
  ['Territories', 'What we are allowed to talk about (see the Radar list).', '', '', 'to fill'],
  ['Code: mascot', 'The recurring character. When it shows up and how it reacts.', '', '', 'to confirm'],
  ['Code: colours', 'Cream #FCF1D4, ink #16100C, pink #FF2F89 (from the FeedMe brand book; the whole palette is on the Brand book tab).', '', '', 'ok'],
  ['Code: typeface', 'Lilita One for headlines, Onest for text (from the FeedMe brand book; see the Brand book tab).', '', '', 'ok'],
  ['Code: slogan', '"Stop scrolling. Just eat."', '', '', 'to confirm'],
  ['Code: recurring format', '1–2 named formats that come back every week.', '', '', 'to create'],
  ...[0, 1, 2].map(i => ['Caution', CAUTIONS[i][1], '', '', 'to confirm']),
  ['Red line', 'We laugh at situations, not at people.', '', '', 'to confirm'],
  ['Final test', 'Would you send this to your group chat without feeling used by a brand?', '', '', 'fixed'],
];

// Added once to brand 1's rulebook when it lacks them (lib/db.js tidyRulebook).
export const BRAND_SECTIONS_ADDED = [
  ['Offer: what only FeedMe does', 'The features only FeedMe has, each one checked in the app today. Ads claim nothing that is not here or in the verified features.'],
  ['Offer: proof', 'What shows it works, with real numbers when we have them. Leave it empty rather than guess.'],
  ['Offer: objections', 'What people say before they try it, each with our answer. One per line: objection → answer.'],
  ['Offer: deals and call to action', 'The live vouchers, sign-up bonus or deals, with their conditions, and the exact call-to-action wording. Empty means no deals in any ad.'],
  ['Audience: false beliefs', 'What our people believe that keeps them stuck, in their words.'],
  ['Audience: myths', 'What the market says that we disagree with.'],
  ['Audience: the common enemy', 'What we stand against, in concrete terms: what dull delivery apps make people do.'],
];
