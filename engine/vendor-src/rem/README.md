# REM bundle: where it comes from and how to rebuild it

`engine/vendor/rem/rem.js` is REM, reverse-engineer-marketing (https://github.com/dansugc/reverse-engineer-marketing,
MIT, licence in `engine/vendor/rem/LICENSE`), bundled into one ES module with node-html-parser 9.0.4 (MIT,
`LICENSE-node-html-parser`). `engine/vendor/rem/harness/` is REM's analysis bundle (analyst role, guardrails, report
template, lessons, one playbook per channel), read by `loadHarness()` and, from piece 3, by Vetto's writer.

REM is not published on npm, so the engine carries this copy. The engine gets no new dependency.

Only `lib/brand-scan.js` loads it. What it uses:

- `reverseEngineer(link, { handles, brandName, maxCredits, onStage })`, the evidence collection;
- `ScrapeCreators`, the paid client (treg or Scrape Creators), for its tests;
- `extractSocials(links)`, REM's own rules for reading TikTok, Instagram, YouTube, X, LinkedIn… accounts from links;
- `extractAppIds`, `linksInScripts`, for their tests;
- `loadHarness`, `renderMarkdown`, `validateReport`, `diffRuns` / `renderDiff`, `parseTarget`, for the later pieces.

REM's own report writer (`analyze/synthesize.ts`) is left out: `no-anthropic.ts` stands in for `@anthropic-ai/sdk`, so
the bundle carries no SDK. Vetto writes with `lib/claude.js`.

## Built from

- REM at commit `5b78198` (18 Oct 2026), plus `vetto-patch.diff`. The patch does five things:
  - `maxCredits: 0` means "no Scrape Creators client at all". Without it, a run with the key set and a budget of 0 still
    tries the first paid calls and marks those areas as errors. With it, the free scan tries no paid call and those
    areas come back as unknowns.
  - The paid calls go through treg when `TREG_TOKEN` is set (25 Nov 2026): the same Scrape Creators paths, at
    `https://treg.to/call/scrapecreators/<path>`, with `X-Treg-Token` and a cap per call (`X-Treg-Route-Max-Cost`,
    `REM_TREG_MAX_COST`, default $0.02). treg answers verbatim, so no collector changes. The cost of each call
    (`X-Treg-Cost-Micro`) adds up in `credits.usd`, and `credits.via` says how the calls went. A path treg does not
    list (404 with `X-Treg-Error: 1`) goes straight to Scrape Creators when `SCRAPECREATORS_API_KEY` is set too.
    `REM_PAID_VIA=direct` skips treg.
  - `reverseEngineer(link, { brandName })` (26 Nov 2026): the name the brand goes by, given by its team, beats the name
    read from the site (og:site_name, title) for every search by name. A site titled "Feed Me" matched strangers'
    founders, X posts and Reddit threads; the brand goes by "feedmeplzthanks".
  - `linksInScripts(html)` (26 Nov 2026): the website collector also reads the store and social links a page sets in its
    own inline scripts (not scripts with `src`), and a real `<a href>` still wins. toqi.life sets its App Store and Google
    Play buttons from JavaScript, so the scan found no app; the App Store search fallback found the app but drops it,
    because its listing has no seller URL to match the domain (another app has the same name).
  - `reverseEngineer('', { handles })` (7 Dec 2026, phase 3 PR E): a brand known only by its accounts, with no website
    and no app link (a café with an Instagram). The target is `kind: "accounts"`; the website, SEO, history and app areas
    are skipped, and the ad libraries, social accounts, founders and community run by the brand's name and handles.
- `entry.ts` here: what the bundle exports.

## Rebuild

From the repository root:

```bash
git clone https://github.com/dansugc/reverse-engineer-marketing external/reverse-engineer-marketing
git -C external/reverse-engineer-marketing checkout 5b78198
git -C external/reverse-engineer-marketing apply ../../engine/vendor-src/rem/vetto-patch.diff
npm ci --prefix external/reverse-engineer-marketing
R=$PWD/external/reverse-engineer-marketing E=$PWD/engine
(cd $R && node_modules/.bin/esbuild $E/vendor-src/rem/entry.ts --bundle --platform=node --format=esm --target=node24 \
  --alias:rem-src=$R/src --alias:@anthropic-ai/sdk=$E/vendor-src/rem/no-anthropic.ts --legal-comments=eof \
  --banner:js="// REM (reverse-engineer-marketing) 0.1.0 at 5b78198 + engine/vendor-src/rem/vetto-patch.diff, bundled with node-html-parser 9.0.4. MIT. Do not edit: rebuild (engine/vendor-src/rem/README.md)." \
  --outfile=$E/vendor/rem/rem.js)
rm -rf $E/vendor/rem/harness && cp -R $R/harness $E/vendor/rem/harness && cp $R/LICENSE $E/vendor/rem/LICENSE
npm run test:one --prefix engine -- test/brand-scan.test.js
```

To move to a newer REM: check out the new commit, apply the patch (fix it if it no longer applies), rebuild, update the
commit in the banner, here and in `test/brand-scan.test.js` (the harness version), and run the tests.
