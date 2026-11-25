# REM bundle: where it comes from and how to rebuild it

`engine/vendor/rem/rem.js` is REM, reverse-engineer-marketing (https://github.com/dansugc/reverse-engineer-marketing,
MIT, licence in `engine/vendor/rem/LICENSE`), bundled into one ES module with node-html-parser 9.0.4 (MIT,
`LICENSE-node-html-parser`). `engine/vendor/rem/harness/` is REM's analysis bundle (analyst role, guardrails, report
template, lessons, one playbook per channel), read by `loadHarness()` and, from piece 3, by Vetto's writer.

REM is not published on npm, so the engine carries this copy. The engine gets no new dependency.

Only `lib/brand-scan.js` loads it. What it uses:

- `reverseEngineer(link, { handles, maxCredits, onStage })`, the evidence collection;
- `extractSocials(links)`, REM's own rules for reading TikTok, Instagram, YouTube, X, LinkedIn… accounts from links;
- `loadHarness`, `renderMarkdown`, `validateReport`, `diffRuns` / `renderDiff`, `parseTarget`, for the later pieces.

REM's own report writer (`analyze/synthesize.ts`) is left out: `no-anthropic.ts` stands in for `@anthropic-ai/sdk`, so
the bundle carries no SDK. Vetto writes with `lib/claude.js`.

## Built from

- REM at commit `5b78198` (18 Oct 2026), plus `vetto-patch.diff`. The patch makes `maxCredits: 0` mean "no Scrape
  Creators client at all". Without it, a run with the key set and a budget of 0 still tries the first paid calls and
  marks those areas as errors. With it, the free scan tries no paid call and those areas come back as unknowns.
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
