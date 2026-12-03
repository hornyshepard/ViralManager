# Reading a new market or culture: the method

Use this when the question is bigger than one segment: "we enter Brazil", "what is Indonesia like for this app", "a new
culture we know nothing about". The avatar run (SKILL.md) stays the engine; this file wraps it in methods that
anthropology, sociology and consumer research have used and tested for decades, so the result can be checked, not just
believed. Added 3 Dec 2026 after the Toqi Brazil runs (avatars, stand-up, comments under news pages).

What it is: **netnography** (ethnography of online communities, Kozinets) plus the classic tools for turning field
material into claims (domain analysis, free lists, coding, consensus) plus the classic tests of whether a claim holds
(triangulation, saturation, negative cases, member checks, agreement between coders, prediction). What it is not:
fieldwork. We read what people publish; we do not live with them. So every page says so, and the native check (phase 7)
is never skipped.

## The principles (why each one is there)

- **Emic before etic** (Pike 1967). Describe the culture in its own categories and words first ("quebrada", "grupo da
  família"), and only then map it to outside frameworks. An outside category imposed first is the tourist's mistake
  that these communities mock.
- **Thick description** (Geertz 1973). A behaviour is not understood until we can say what it means to the people
  doing it, in its context: the wink, not the eyelid. Every finding answers "what does this mean to them?", not only
  "what happens".
- **Country scores are priors, not findings.** Hofstede's six dimensions (Hofstede, Hofstede & Minkov 2010), the
  Inglehart-Welzel cultural map from the World Values Survey, Hall's high/low context (1976) and Meyer's Culture Map
  (2014) are large, tested datasets about nations. They are useful as starting hypotheses and are criticised for
  treating a country as one culture (McSweeney 2002). Use them in phase 1 to say what to expect, then let the field
  material confirm or overturn each one, in writing.
- **Read the culture's own scholars.** Every market has anthropologists who wrote about it from inside (for Brazil,
  Roberto DaMatta on the "jeitinho", the malandro, the house and the street). One afternoon with them prevents a
  week of rediscovering the obvious.
- **Trustworthiness** (Lincoln & Guba 1985): credibility, transferability, dependability, confirmability. In practice:
  several source types, a written trail from claim to evidence, and someone from the culture who can say "no".

## The phases

Each phase has: the practice it comes from, what we do online and free, what it produces, and the gate that must pass
before the next phase. Folder: `research/markets/<YYYY-MM-DD>-<market>/`, one sub-folder per phase (`0-frame/`,
`1-priors/`…), and `market.md` at the top.

### 0. Frame and reflexivity
- **Practice**: reflexivity (every ethnography states the researcher's position and assumptions).
- **Do**: write the question (what decision this serves: launch, positioning, content, which segment first), the
  scope (country, region, language, age bands, platforms), and **what we already believe** about this market, each
  belief as one line. Those beliefs are tested later; a belief nobody wrote down is never tested.
- **Out**: `0-frame/frame.md`. **Gate**: the team says yes to the question and scope.

### 1. Priors (etic, desk, one day)
- **Practice**: comparative cultural datasets; the culture's own literature.
- **Do**: the market's Hofstede scores, its place on the WVS cultural map, Hall/Meyer context and feedback styles,
  basic facts that change behaviour (age pyramid, internet and smartphone share, dominant platforms and messaging
  apps, payment habits, religion mix, regions, languages, the calendar of holidays, exams, seasons and events), and
  2-4 texts by the culture's own scholars and journalists. Then the **web layer** of the humour run (canon, what is
  fast now, red lines, brands that got it right), with a source on every line.
- **Out**: `1-priors/priors.md`: 10-20 hypotheses, each with its source and "how we will check it in the field".
  **Gate**: every hypothesis has a check.

### 2. Site selection and immersion (netnography)
- **Practice**: netnography (Kozinets 2010, 2020). Choose sites that are **relevant, active, interactive,
  substantial, heterogeneous and data-rich**; keep an **immersion journal**; separate archival data (what exists),
  co-created data (what we prompt, here none) and field notes (what we notice).
- **Do**: list 15-30 candidate sites across types: the community's own posts (the avatar formats), humour sources
  (stand-up specials, meme pages), comments under news and entertainment pages, reviews of apps and products in the
  category, forums and Reddit-like places, the category's creators. Score each on the six criteria (0-2). Keep the
  best 8-12, at least four types. While reading, write the journal: date, site, what surprised you, what you did not
  understand (those are the leads).
- **Out**: `2-sites/sites.tsv` (site, type, six scores, why), `2-sites/journal.md`.
  **Gate**: at least four source types and both men and women, more than one region and age band represented, or
  the gap is written down as a limit.

### 3. Domains and free lists (what belongs to what)
- **Practice**: cultural domain analysis (Spradley 1979; Borgatti 1994; Weller & Romney 1988). People's own lists
  show which items belong to a domain and how central each is.
- **Do**: the internet is full of free lists made by the culture itself: starter packs, "todo grupo da família tem",
  "types of", "what's in my bag", tier lists, "things only X understand", top-10 comments. Take each list as one
  informant's list, in order. Normalise synonyms (`freelist.py --map`) and compute **Smith's salience index**
  (`scripts/freelist.py`): items named early and by many lists are the core of the domain; items named once are the
  edge. Do it per domain (the family group's characters, a student's kit, the shop's client types, what is cringe).
  Then **Spradley's domain analysis**: for the strongest items, write the semantic relationship ("X is a kind of Y",
  "X is a way to do Y", "X is a reason for Y", "X is used for Y", "X is a stage of Y", "X is a place for Y"…) to see
  how the culture itself sorts its world.
- **Out**: `3-domains/<domain>.tsv` (lists), `<domain>.salience.tsv`, `domains.md`.
  **Gate**: at least 10 lists per domain from at least 5 different accounts, or the domain is marked "thin".

### 4. Reading and coding (from material to themes)
- **Practice**: thematic analysis (Braun & Clarke 2006) and grounded-theory coding (Corbin & Strauss 2015):
  open codes on the material, grouped into categories, then themes; constant comparison; a codebook with a definition
  and an example per code.
- **Do**: the avatar run's steps 3-5 are this phase for each segment (notes.md is the open coding, profile.md the
  themes). Add a shared `4-codes/codebook.md`. For the humour layer, the stand-up laughs and the comment labels are
  coded with the same codebook (topic, mechanism, target).
- **Out**: `codebook.md`, coded files, `themes.md`.
  **Gate: two coders agree.** A second agent codes a random 15-20% of the same units blind, without seeing the first
  labels. Compute **Cohen's kappa** with `scripts/agreement.py`. 0.61-0.80 is substantial agreement, above 0.80 almost
  perfect (Landis & Koch 1977). Below 0.6, the codebook is unclear: sharpen the definitions and recode, do not average.
  **Gate: saturation.** Track new codes per unit read (`agreement.py --saturation`). Stop when about ten consecutive
  units add no new code (in interviews basic themes appear by about six and saturate by about twelve: Guest, Bunce &
  Johnson 2006). If the curve has not flattened, read more, or mark the theme as open.

### 5. Interpretation (what it means)
- **Practice**: the lenses below are the tested ones for culture and consumption. Use the ones the material calls
  for; name the lens next to every interpretation.
  - **Distinction and capital** (Bourdieu 1979): taste as a class marker; economic, cultural and social capital; who
    looks down at whom. Gives the status ladder (newbie → regular → insider → elder) its reason.
  - **Front and back stage, frames** (Goffman 1959, 1974): what people show in public posts vs what they admit in
    comments; which frame ("this is a joke", "this is serious") a post sets.
  - **Purity and danger** (Douglas 1966): what is out of place is dirt; taboo and cringe mark the culture's
    boundaries. **Jokes as anti-rites** (Douglas 1968): a joke is allowed when the social structure already contains
    the tension it plays on; that is why the same joke is funny in one group and offensive in another.
  - **Joking relationships** (Radcliffe-Brown 1940): who may mock whom (in-laws, cousins, the group) and who may not.
  - **Rites and liminality** (Turner 1969): the calendar's rituals (Carnaval, exams, the end of year), the passages
    (first job, first apartment), and the moments when normal rules pause.
  - **Meaning transfer** (McCracken 1986) and **fast vs slow culture** (McCracken 2009): how meaning moves from the
    culture into goods and from goods into people; which meanings last years and which expire in weeks.
  - **Cultural contradictions and myths** (Holt 2004; Holt & Cameron 2010): the tensions a society lives with (work
    vs dignity, family love vs family noise), and the myths that resolve them. Brands that matter take a side in a
    real tension.
  - **Codes and myths in signs** (Barthes 1957; dominant, residual and emergent culture, Williams 1977): what is
    mainstream now, what is fading but still loved (nostalgia), what is coming.
  - **Humour and class** (Kuipers 2006): humour styles differ by class, age and nation; what one group finds funny the
    other finds vulgar or stiff.
- **Out**: `5-meaning/interpretation.md`: the culture's 5-8 core tensions, its status ladders, taboos and sacred
  things, its rituals and calendar, its humour map (who laughs at what, who may joke about whom), fast vs slow lists.
  **Gate: negative cases.** For every theme, look for the material that does not fit and write it down. A theme with
  no exceptions found was probably not searched hard enough.

### 6. Triangulation and priors check
- **Practice**: triangulation (Denzin 1978): the same claim from different source types, methods or coders.
- **Do**: for each finding, mark which source types support it (own posts, comments under news, stand-up, reviews,
  forums, web sources). A finding seen in one type is a lead; in two, plausible; in three or more, a finding. Then go
  back to `1-priors/priors.md` and mark each hypothesis confirmed, nuanced or overturned, with the evidence. The Toqi
  example: "WhatsApp group humour is everywhere" held in the avatar posts, was absent from 7,311 comments under news
  pages, and appeared in stand-up only as mum fighting autocorrect: a finding about where the humour lives, not just
  whether it exists.
- **Out**: `6-check/triangulation.tsv` (finding, sources, strength), `priors-checked.md`.
  **Gate**: every finding shown to the team carries its strength.

### 7. Native check and prediction (the test)
- **Practice**: member checking (Lincoln & Guba 1985) and prediction as validation.
- **Do**, cheapest first:
  1. **Native read.** A person from the culture (and if possible from the segment) reads the summary, the avatars and
     the humour map and marks each line right, wrong or "a tourist would say this". Record their marks; never
     overwrite them.
  2. **Blind prediction.** Before looking at the numbers, predict for 20 held-out posts or comments which will be
     shared, saved or laughed at most, and why, from the method's findings alone. Then compare with the real numbers.
     Better than chance with reasons that held = the reading works. A miss shows which finding is wrong.
  3. **Live test.** When the team agrees, two or three pieces built from the findings go out (organic or a small
     paid test with a cost and a yes), and the result is read against the account's median.
- **Out**: `7-test/native.md`, `7-test/predictions.tsv`, the result.
  **Gate**: no market brief is called "done" without at least the native read.

## Calibrate the method on a culture we know

Before trusting the method on a market nobody on the team knows, run it once, quickly, on one the team knows as
natives (Romania, Moldova, or the Romanian diaspora in the Netherlands) and let Dumitru or Alina do phase 7. If it gets
the home culture right, and they can point to what it got wrong, the next run on an unknown market starts from a
corrected method. Write what changed in this file.

## What the first test showed (3 Dec 2026, Brazil data)

The gates were run on material from the Toqi Brazil runs (files in `research/humour-lab/2026-12-02-v0/`):
- **Two coders, joke or not**, on 200 comments under news and entertainment pages (`pages/gold/`): raw agreement
  87%, but kappa 0.56, so the gate failed. Raw agreement looks good only because most comments are not jokes; kappa
  shows the real picture. The disagreements were political sarcasm ("obrigado lula": a joke or an opinion?) and
  callbacks only someone who saw the post gets (an actor's old role). Fix in the codebook: a separate class for
  political sarcasm, and the coder always sees the post's caption next to the comment.
- **The automatic signal** (a laugh mark in the comment) against the hand labels on 1,956 comments: 88% raw
  agreement, kappa 0.46. A regex can pre-sort; it cannot label.
- **Saturation** of the stand-up codes (104 laughs): 66 distinct mechanism codes and 35 topic codes, still growing at
  the last laugh. The v0 reading had no codebook, so every reader wrote codes in their own words and nothing
  saturates. Fix: a fixed codebook before coding, new codes only by a written decision.

## The market brief (what the team receives)

One private page in the Vetto look, Romanian, and `market.json` next to it:
1. The question and the scope; what we believed before (with checked marks).
2. The 5-8 core tensions, each with its strength (sources) and an example.
3. The segments and their avatars (from the avatar runs), with how they relate.
4. The cultural code: words, objects, places, references, sounds; fast vs slow.
5. The humour map: mechanisms, targets, who may joke about whom, the canon and what is fast now.
6. Taboos, sacred things and red lines for a brand.
7. The calendar: rituals, seasons, exams, holidays, events.
8. Entry risks and the three things we would test first.
9. Limits: what we could not read, which voices are missing, and the native check's marks.

## Ethics (AoIR guidelines, franzke et al. 2020)

Public posts only, read logged out. No handles of commenters on any page, no quote over 15 words, composites never
one real person, no inference of sensitive traits beyond what a post states about itself. Communities in distress
(health, grief, minors) are not mined for content. These match the rules in SKILL.md.

## Sources

- Barthes, R. (1957) *Mythologies*.
- Bernard, H. R. (2017) *Research Methods in Anthropology*, 6th ed.
- Borgatti, S. P. (1994) Cultural domain analysis. *Journal of Quantitative Anthropology* 4.
- Bourdieu, P. (1979) *La Distinction*.
- Braun, V. & Clarke, V. (2006) Using thematic analysis in psychology. *Qualitative Research in Psychology* 3(2).
- Cohen, J. (1960) A coefficient of agreement for nominal scales. *Educational and Psychological Measurement* 20(1).
- Corbin, J. & Strauss, A. (2015) *Basics of Qualitative Research*, 4th ed.
- DaMatta, R. (1979) *Carnavais, malandros e heróis*.
- Denzin, N. K. (1978) *The Research Act*, 2nd ed.
- Douglas, M. (1966) *Purity and Danger*; (1968) The social control of cognition: some factors in joke perception.
  *Man* 3(3).
- franzke, a. s., Bechmann, A., Zimmer, M., Ess, C. & AoIR (2020) *Internet Research: Ethical Guidelines 3.0*.
- Geertz, C. (1973) *The Interpretation of Cultures*.
- Goffman, E. (1959) *The Presentation of Self in Everyday Life*; (1974) *Frame Analysis*.
- Guest, G., Bunce, A. & Johnson, L. (2006) How many interviews are enough? *Field Methods* 18(1).
- Hall, E. T. (1976) *Beyond Culture*.
- Hofstede, G., Hofstede, G. J. & Minkov, M. (2010) *Cultures and Organizations*, 3rd ed.
- Holt, D. B. (2004) *How Brands Become Icons*; Holt, D. & Cameron, D. (2010) *Cultural Strategy*.
- Inglehart, R. & Welzel, C. (2005) *Modernization, Cultural Change, and Democracy*; the WVS cultural map.
- Kozinets, R. V. (2010, 2020) *Netnography*.
- Kuipers, G. (2006) *Good Humor, Bad Taste: A Sociology of the Joke*.
- Landis, J. R. & Koch, G. G. (1977) The measurement of observer agreement for categorical data. *Biometrics* 33(1).
- Lincoln, Y. S. & Guba, E. G. (1985) *Naturalistic Inquiry*.
- McCracken, G. (1986) Culture and consumption. *Journal of Consumer Research* 13(1); (2009) *Chief Culture Officer*.
- McSweeney, B. (2002) Hofstede's model of national cultural differences and their consequences. *Human Relations*
  55(1).
- Meyer, E. (2014) *The Culture Map*.
- Pike, K. L. (1967) *Language in Relation to a Unified Theory of the Structure of Human Behavior*, 2nd ed.
- Radcliffe-Brown, A. R. (1940) On joking relationships. *Africa* 13(3).
- Romney, A. K., Weller, S. C. & Batchelder, W. H. (1986) Culture as consensus. *American Anthropologist* 88(2).
- Smith, J. J. (1993) Using ANTHROPAC 3.5 and a spreadsheet to compute a free-list salience index. *Cultural
  Anthropology Methods* 5(3).
- Spradley, J. P. (1979) *The Ethnographic Interview*; (1980) *Participant Observation*.
- Turner, V. (1969) *The Ritual Process*.
- Weller, S. C. & Romney, A. K. (1988) *Systematic Data Collection*.
- Williams, R. (1977) *Marxism and Literature*.
