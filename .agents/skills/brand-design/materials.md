# Materials (Gate 5), checked 26 Nov 2026

Every material goes into the job's `sources.md`: link, author, licence, attribution line. No licence, no use.

## Photos, illustrations, audio: Openverse
Free, openly licensed media (Creative Commons and public domain), search without an account.
```
curl -s "https://api.openverse.org/v1/images/?q=<words>&license_type=commercial,modification&page_size=20&category=photograph"
```
- Useful params: `category` (photograph, illustration, digitized_artwork), `aspect_ratio` (square, tall, wide),
  `size` (large), `license` (cc0, pdm, by, by-sa), `source`, `creator`.
- Each result has `url`, `thumbnail`, `foreign_landing_url`, `creator`, `license`, `license_url` and a ready
  **`attribution`** sentence: copy it into `sources.md`, and into the work when the licence is BY or BY-SA.
- For ads prefer `license=cc0,pdm` (no credit needed). BY-SA means the derived piece must carry the same licence:
  avoid it for ads.
- Anonymous limits: 20 per page, 240 results per query, 100 calls a minute, 1000 a day. Enough for a job.
- Do not use the media of a real person in an ad without a model release; Openverse does not give one.

## Fonts
- **fontpool** MCP (user scope, `npx -y fontpool@1.4.1`, MIT, code read 1 Dec 2026: it fetches only from the font
  providers and writes only inside the project): one search over Fontshare, Fontsource and Google, 2,168 families
  with categories and the foundry's description; it can download woff2 and write `@font-face` for HTML renders.
  Which of them work in Figma: SKILL.md, Gate 5, "Fonts: choose wide, build with what Figma has".
- Google Fonts list with licences: `external/ui-ux-pro-max-skill/src/ui-ux-pro-max/data/google-fonts.csv` and
  `google-font-licenses.json` (all OFL or Apache: free for ads and merch).
- Pairings by mood (the typical ones, to move away from): `search.py "<mood>" --domain typography`.
- Fonts that come into Figma as live text through the DesignAgent bridge: memory `figma-designagent-bridge-quirks`.

## Icons and illustrations: Icons8 (also inside Lunacy)
- Free only with a **visible link to https://icons8.com** in the work (for social and video: in the description or
  credits), no modifying the icons, low-resolution PNG only, no SVG.
- A graphics subscription (about $9.99 a month) removes the link and gives SVG. Paid: ask first with the price.
- For ads, prefer drawing the few icons needed, or a free open set the team approves.

## Web components and effects (landing pages and HTML pieces only, never static Figma pieces)
- **21st.dev** (`@21st-dev/cli`, MIT): `21st search`, `21st add <user>/<slug>`, `21st install-skill`. Needs a login
  (`21st login`, the user's own step: it saves a token). Free account: 2 component installs a day; `generate` needs a
  paid plan. Ask before installing it globally.
- **Canvas UI** (canvasui.dev, local copy `external/canvas-ui`): 38 canvas effects (Liquid, Glass, Frost, Glitch,
  VHS, Retro Dither, Ink Object, Particle Reveal, ASCII...). `npx shadcn@latest add @canvas-ui/<name>-react`.
  Licence MIT + Commons Clause: use inside a site, never resell the components. Needs Chrome 157+ for the real effect.
- **BoardUI** (`external/boardui`, MIT): 90 dashboard and AI-product components and a strict token system. Only for
  product-UI pieces.
- **bencho** (`external/bencho`, MIT): 43 animated React blocks and 30 code-made UI sounds. Motion ideas for a
  landing page only.
- **HorizonX** (horizonx.so): paid subscription library (UI kits, Figma templates, shaders, textures, mockups, 3D,
  icons), from $24.99 a month. Only with the team's yes and the price. Its brand identity packs are read for craft
  by the doom-scroll; they are invented brands.

## Generated pictures
- nano-banana-pro on Cloudflare through Vetto Studio (`vetto-studio` skill). Paid: show the estimate, wait for a yes;
  `studio.py image --brand SLUG --go` asks the brand's cap first and writes the cost into Vetto. Never a direct call.
- Never generate or redraw a brand's face or mascot (FeedMe's: `examples/feedme.md`), never put a real person's likeness in, never redraw a photo reference as
  vector art.
