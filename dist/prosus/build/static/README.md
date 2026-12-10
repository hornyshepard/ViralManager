# Vetto for Prosus colleagues (plugin `vetto`, 0.42.0)

The creative and marketing skills the Vetto team uses every day, for your own brands and tests: ideas on an ad
ladder, research in two directions, a brand's identity read from public material, brand design in Figma, video study,
anti-average choices, and production on your own provider key. Two skills also run a brand's test inside Vetto
through the Vetto MCP.

Every paid step in this plugin runs on **your own key**, shows its estimate first and waits for your yes. Nothing is
posted anywhere by these skills.

## Install

1. **Get the plugin.**
   - From the Prosus plugin library, once it is published there: open the plugins list in Claude, find **vetto**,
     install it.
   - Before that, from a copy of this folder, for one session of Claude Code:

     ```bash
     claude --plugin-dir /path/to/dist/prosus/plugin
     ```

2. **Your settings** (only for the paid parts; everything free works without them):

   ```bash
   mkdir -p ~/.vetto && cp config.example.env ~/.vetto/config.env && chmod 600 ~/.vetto/config.env
   ```

   Then open `~/.vetto/config.env` and fill in only the keys you will use. The file lists, for each key, which skill
   needs it and what it costs. Pictures and video need no key: Vetto makes them (`vetto_generate`) and pays with its own.

3. **Tools on your machine**, for the scripts: Python 3 with numpy and Pillow (`python3 -m pip install numpy pillow`),
   ffmpeg and yt-dlp (`brew install ffmpeg yt-dlp`), Node 18 or later. Optional: `whisper-cli` with a ggml model in
   `~/.vetto/models/ggml-small.bin` for transcripts; for `reverse-brand-identity`'s site crawl, Playwright in your work
   folder:

   ```bash
   mkdir -p ~/Vetto/external/design-tools && cd ~/Vetto/external/design-tools && npm init -y && npm i playwright-core && npx playwright-core install chromium
   ```

4. **Your work folder** is `~/Vetto` (set `VETTO_HOME` in `~/.vetto/config.env` to use another). Jobs, research,
   ideas and the design library are written there, never inside the plugin (it is replaced on every update).

5. **Vetto account** (only for the second tier below): ask Claude *"Vetto, sign me up"*. It asks your email, sends a
   6-digit code, and keeps your brand's key in `~/.config/vetto/keys.json`, readable by you only. The MCP talks to
   `https://staging.vetto.world`.

## Two tiers

- **Works without a Vetto account** (9 skills): everything is saved in your work folder.
- **Needs a Vetto account and the MCP** (2 skills): the brand's test file lives in Vetto, with every version, yes or
  veto and dollar. `research-market-brand`, `research-culture-audience`, `ad-ladder` and `vetto-studio` also save into
  Vetto when you name a brand that is there; without one they save locally.
- **Third-party skills** (3, MIT licence, see `NOTICE`): `ab-testing`, `ad-creative`, `aso`.

## The skills

### Without a Vetto account

| Skill | What it does | Ask it like this | Costs | Needs |
|---|---|---|---|---|
| `ad-ladder` | The one entry to ideas: puts every ad or post on a six-rung ladder (TOFU/MOFU/BOFU) and turns it into a coded brief, from a plan, a trend or a story with the product inside. | "Plan 10 ads for our merch drop, one per rung." | Free. The trend-jacking study of other accounts is paid (about 0.45 USD for two accounts x 30 posts), asked first. | Python 3. For the trend study: `TREG_TOKEN` or `SCRAPECREATORS_API_KEY`, ffmpeg. |
| `research-market-brand` | Research direction 1: how a brand gets customers (ads, channels, store listing, reviews) and where it stands against its competitors, every finding with its source. | "How does acme-tea.com get its customers, and who are its competitors?" | The free part costs nothing. Ad libraries and social numbers: about 25-50 Scrape Creators credits a brand, asked first. | Node (npx) for the REM scan; for the paid part: the Vetto scan (no key of yours) or `SCRAPECREATORS_API_KEY`. |
| `research-culture-audience` | Research direction 2: who the people are, read from their own posts, comments, ads and reviews; ends in segments, avatar cards and the creator this audience would follow. | "Who is the audience of reformer pilates in Amsterdam? Make avatars." | Free (public pages, read in the browser). | Node, ffmpeg; `whisper-cli` for transcripts (optional). |
| `reverse-brand-identity` | Reads an existing brand's look (fonts, colours, layouts, logo) and/or its words (voice, tone) from public material, and proves it with a blind test. | "Reverse-engineer the visual identity of brand.com." | Free. | Python 3, Node, Playwright in your work folder (step 3). |
| `brand-design` | Every graphic or brand piece that ends in Figma, through eight gates: brief, anti-default, real examples, craft, licensed materials, build, checks, veto. | "Three Instagram story options for our launch, in Figma." | Free, except generated pictures (about 0.15 USD each), asked first. | A Figma MCP with an edit seat; optional fontpool MCP. |
| `vetto-studio` | The one entry to production: pictures, video and landing pages from a reference or a brief, with "what I understood", an estimate and a yes before every paid call. | "Make one like this TikTok, with our product." | Picture ~0.15 USD; video 0.09-0.15 USD/s; swap ~0.17 USD/s. Always asked first. | `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`; `REPLICATE_API_TOKEN` for swaps; ffmpeg, yt-dlp, Pillow. |
| `video-study` | Measures how a short video is edited (cuts per second, punch-ins, grade, music, loudness) and draws a storyboard, a number behind every claim. | "How is this reel edited? What pace does it have?" | Free, local. | ffmpeg, Python 3 with numpy and Pillow. |
| `antialgorithm` | Stops the safe, average pick on any open creative choice: names the default, then moves away from it with a reason. | "These hooks feel generic. Push them." | Free. | Python 3; `rsvg-convert` for its SVG check. |
| `design-doomscroll` | A daily scroll of design showcase sites that keeps why each project works in a design library `brand-design` searches. | "Do today's design scroll." | Free. | The browser in Claude; Python 3. |

### With a Vetto account (the Vetto MCP)

| Skill | What it does | Ask it like this | Costs | Needs |
|---|---|---|---|---|
| `vetto-tests` | Runs a brand's growth test in Vetto from the chat, stage by stage (research, profile, goals, channels, sale, look, system, content, the evening numbers), then the strategies for the goals, the outreach list and the press coverage with its pull-through, with every version, yes or veto and dollar saved. | "Let's work on the test for my brand. Where are we?" | Free in itself; each paid step it calls is asked first and counted against the brand's monthly cap. | A Vetto account (sign up in the chat). |
| `audience-profile` | Turns the approved research into the audience profile: segments, the one to aim at, value proposition, positioning, main message and 3-5 ad angles with testable hypotheses. | "Who do we sell to, and with which message?" | Free. | A Vetto account, and both research directions done. |

### Third-party (MIT, coreyhaines31/marketingskills)

| Skill | What it does | Ask it like this | Costs | Needs |
|---|---|---|---|---|
| `ab-testing` | Plans and reads an A/B test: hypothesis, one variable, metric, sample size, duration, significance. | "How long should I run this test of two hooks?" | Free. | Nothing. |
| `ad-creative` | Writes and iterates ad copy at scale: hooks, headlines, primary text, variants per platform. | "20 headline variants for this ad, Meta and TikTok." | Free. | Nothing. |
| `aso` | Audits an App Store or Google Play listing: keywords, title, screenshots, ratings, competitors. | "Audit our App Store page; why aren't people downloading?" | Free. | Nothing. |

## The rules every skill keeps

- A paid call runs only after your yes to its estimate, on your own key from `~/.vetto/config.env`.
- A model's safety filter is never worked around. One person per video; no real person changed without consent.
- Keys stay on your machine: never in the chat, an answer, an error or a shared file.
- You decide and can veto every proposal; a "no" with its reason is kept and the next job reads it.
- Nothing is posted or published for you.

## Feedback

Tell us in the Slack channel **#vetto-world**: which skill, what you asked, what came back, and what you expected
instead. A "no" with its reason helps most. (The channel is private while the plugin is first tried; ask the Vetto
team to be added.)

## Usage counter (next step, not in this version)

We want to know which skills help: installs, runs per skill, and each "no" with its reason. This version sends
nothing anywhere. The plan, when Vetto has an endpoint for it: off by default, switched on with `VETTO_USAGE=on` in
`~/.vetto/config.env`; a plugin hook would send only the plugin version, the skill name, the event (`install`, `run`,
`no`) and the reason you typed for a "no", with a random install id and no name, email, brand, prompt or file.

## Updates

This plugin is generated from the Vetto team's own skills by `dist/prosus/build.mjs` in the Vetto repository, never
edited by hand (`GENERATED.md` says from which version). Ask for changes in #vetto-world.
