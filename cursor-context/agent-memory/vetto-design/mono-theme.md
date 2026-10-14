---
name: mono-theme
description: The "mono" interface variant (PR #114, 8 Oct 2026) after Marino's advice - chrome roles in theme.css, theme-mono.css, the ENGINE_THEME / per-person switch, the slate chart decision, how it is tested
metadata:
  type: project
---

On 8 Oct 2026 (evening) Dumitru approved a "generic and elegant" variant of the UI as a **localhost preview only**, next to B (live). Built as [PR #114](https://github.com/hornyshepard/ViralManager/pull/114), not to be merged without a separate yes.

**Why:** Marino (head creative): Vetto is a layer over other people's creative work, so colours/gradients/Spectrum in the tool colour the judgement of the campaign. Dumitru's limits: grey, never pure black (he has hated black for two years); warm and airy, because all black and white is depressing for a creative; identity lives in the letters (Koh Santepheap) and the logo. Marino was to send colour-system examples via HQ: expect a second iteration.

**How it is built (contracts):**
- theme.css got **chrome roles** with B's values: `--accent`, `--nav-line`, `--primary-ring/-face/-face-hover/-ink`, `--primary-shader`, `--ok-line`, `--art-wash/-thumb/-hero/-login`, `--stage-art`. Any new chrome colour should use a role, never `--v-*` or `--art-*` directly, or mono leaks.
- `public/theme-mono.css` = `:root[data-theme="mono"] {tokens}` + a few `:root[data-theme="mono"] <sel>` overrides (including other agents' hardcoded indigo in brand.css/ideas.css). Linked last, only in mono.
- `themeOf(user)` in lib/html.js: `users.ui_theme` (account menu "Interface: Color · Mono", POST /interface in routes/vetto.js) > `ENGINE_THEME` > color.
- Palette: paper #F7F6F3, ink #292724, primary graphite #32302C (hover #423F3C), muted #63605B, bad #A04037, **data slate #5A6D86** (single series, cool against warm UI, C 0.045, 5.3:1). State chips neutral, dot shape = state (filled ok, hollow warn, red dot bad). Login in mono is light paper, not dark.
- test/theme-mono.test.js resolves every chrome paint through the mono tokens; B is the positive control. When others add page CSS with direct colour, this test will fail under mono: add an override in theme-mono.css or ask them to use roles.

**How to apply:** for the next iteration (Marino's examples), change only theme-mono.css tokens; keep B untouched. Preview folder `scratchpad/vetto-design-mono/` (start.sh, setup.sh, shoot.mjs with THEME=color|mono, chrome-audit.js, build-compare.py → compare/index.html). Related: [[option-b-build]], [[feedback-no-gradient-on-data]], [[pr-screenshots-branch]].
