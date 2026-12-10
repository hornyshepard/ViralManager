# The Vetto plugin for Figma

A panel inside Figma with the brand's data from Vetto, so a person can design by hand in Figma with the brand next to
them. The plan, the decisions and what comes next are in `research/figma-plugin/PLAN.md`.

Three tabs:
- **Brand:** the brand, your role, and its approved visual language (colours, fonts, voice). Nothing is shown that Vetto
  would have to guess: a brand with no approved look says so. **Add the kit to this file** makes a colour style per
  colour and a text style per font (`Vetto/<brand>/…`), only on that click; a second click updates the same styles.
- **Pieces:** the brand's statics and carousels, each with the state of its brief. **Place it** shows only on a piece
  whose brief is approved (the others say "brief not approved"). It makes one frame per slide at the brief's size, to the
  right of what is on the page, with the brief's blocks in order as named layers: the text blocks with the brief's words
  in the brand's fonts and colours, the pictures as empty dashed boxes to fill. A logo box only when the brief ticked the
  logo yes. If this computer lacks one of the brand's fonts, nothing is placed and the plugin says which to install: it
  never puts Inter in its place.
- **Send:** select the frames you made from a piece and send them. Each one is linked to its piece with the frame's link
  (made in Figma, with the plugin), and a piece not made yet moves to *generated*. Never to *approved*: the yes is given
  in Vetto (Studio → Batches). A frame placed for another brand, or not placed from a piece, is not sent, and says why.
  A viewer's key sends nothing.
- **Check:** select one frame and check it. The plugin reads the frame in Figma with the same reader Claude runs
  (`engine/lib/figma-read-piece.txt`, read-only), and Vetto checks it against the brand (`POST /api/v1/pieces/:id/check`,
  the same checker as `vetto_piece_check`): fonts, contrast, words on a picture, paint, safe zone, clipping, black, the
  brand's accent, the marks that need a tick, guides, copy, facts and export size. The panel lists pass / warn / fail,
  fails first, each with a link that selects the layer to fix. A frame made by hand is checked against the piece you
  pick. It flags; people decide: Check moves, approves and posts nothing, and a frame's words are only read. A viewer's
  key checks nothing.

It never spends, posts, approves or deletes. It generates no pictures.

## Signing in: a key per brand

- Each person makes their own key in Vetto, on **Signal → Experiments**, and pastes it once per brand. It is the same
  key the Vetto MCP uses: one key names one person in one brand.
- The plugin keeps keys in `figma.clientStorage`: on this computer, for this person only, never in the file.
- A viewer's key reads only; an owner's or an editor's key also sends frames back.
- Never a password, never the email code, never a cookie (`credentials: 'omit'`).
- **Remove this brand from the plugin** forgets the key here. To stop a key everywhere, remove it on Signal →
  Experiments.

## Trying it (development plugin)

1. Figma desktop app → **Plugins → Development → Import plugin from manifest…** → pick `figma-plugin/manifest.json`.
2. Run it from **Plugins → Development → Vetto**. Pick *staging.vetto.world* and paste a staging key.

Before it can be shared with the organization (a private plugin), Dumitru creates the plugin in Figma (**Plugins →
Development → New plugin**), which gives its real `id`; that id replaces `vetto-dev` in `manifest.json`. The
organization's admin then approves it. It is not published to Figma Community (decision 1 of the plan).

**On the Vetto side:** the API answers the panel's calls (CORS for `/api/v1`, step P1 of the plan). If Vetto cannot be
reached, the panel says so.

## Changing it

- `lib/core.js`: the pure part (keys, roles, the look, the pieces list, sizes), tested by Node.
- `src/code.js`: Figma's main thread (the keys in `clientStorage`, placing frames, the kit, the selection for Send, reading
  a frame for Check). `build.mjs` puts the engine's frame reader in front of it as `readPiece`.
- `src/ui.html`: the panel; its network calls run here.
- `node build.mjs` writes `code.js` and `ui.html` next to the manifest (the files Figma loads). Commit them.
- `npm test` (in this folder) runs the tests, and checks the built files are up to date. `test/place.test.js` runs the
  built `code.js` against a small stand-in for Figma's API. The engine's `npm test` runs them too
  (`engine/test/figma-plugin.test.js`), and `engine/test/plugin-send.test.js` runs `lib/core.js` against the real API.
  `test/check.test.js` reads a stand-in frame (`test/frame.mjs`) with the built reader; `engine/test/plugin-check.test.js`
  runs Check end to end against the real API (C95, C98).
