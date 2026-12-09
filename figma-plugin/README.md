# The Vetto plugin for Figma

A panel inside Figma with the brand's data from Vetto, so a person can design by hand in Figma with the brand next to
them. The plan, the decisions and what comes next are in `research/figma-plugin/PLAN.md`.

This version reads only:
- **Brand:** the brand, your role, and its approved visual language (colours, fonts, voice). Nothing is shown that Vetto
  would have to guess: a brand with no approved look says so.
- **Pieces:** the brand's statics and carousels, each with the state of its brief. A piece can be placed in Figma
  only once its brief is approved (that comes in the next step).

It never spends, posts, approves or deletes.

## Signing in: a key per brand

- Each person makes their own key in Vetto, on **Signal → Experiments**, and pastes it once per brand. It is the same
  key the Vetto MCP uses: one key names one person in one brand.
- The plugin keeps keys in `figma.clientStorage`: on this computer, for this person only, never in the file.
- A viewer's key reads only; an owner's or an editor's key will also send frames back and run checks.
- Never a password, never the email code, never a cookie (`credentials: 'omit'`).
- **Remove this brand from the plugin** forgets the key here. To stop a key everywhere, remove it on Signal →
  Experiments.

## Trying it (development plugin)

1. Figma desktop app → **Plugins → Development → Import plugin from manifest…** → pick `figma-plugin/manifest.json`.
2. Run it from **Plugins → Development → Vetto**. Pick *staging.vetto.world* and paste a staging key.

Before it can be shared with the organization (a private plugin), Dumitru creates the plugin in Figma (**Plugins →
Development → New plugin**), which gives its real `id`; that id replaces `vetto-dev` in `manifest.json`. The
organization's admin then approves it. It is not published to Figma Community (decision 1 of the plan).

**Needed on the Vetto side:** the API must answer calls from the plugin's panel (CORS for `/api/v1`, step P1 of the
plan). Until that is on staging, the panel says "Vetto could not be reached".

## Changing it

- `lib/core.js`: the pure part (keys, roles, the look, the pieces list, sizes), tested by Node.
- `src/code.js`: Figma's main thread (the keys in `clientStorage`; placing frames comes later).
- `src/ui.html`: the panel; its network calls run here.
- `node build.mjs` writes `code.js` and `ui.html` next to the manifest (the files Figma loads). Commit them.
- `npm test` (in this folder) runs the tests, and checks the built files are up to date.
