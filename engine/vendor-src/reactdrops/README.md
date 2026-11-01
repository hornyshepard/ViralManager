# ReactDrops bundle: where it comes from and how to rebuild it

`public/vendor/reactdrops/reactdrops.js` and `reactdrops.css` are a bundle of ReactDrops components
(https://github.com/crisjavr/reactdrops, ReactDrops Component License 1.0, the licence sits next to the bundle).
The licence lets us use and change the components inside our own product (Vetto is an end product). It does not let us
hand them out as a kit, so this folder is not a library for anyone else.

The bundle carries React 19 and GSAP inside it. It is plain JavaScript that sets `window.RD`:

- `RD.mount(el, name, props, html)` renders one component into `el` and returns `{ ref, unmount }`;
- `RD.unmountAll(scope)`;
- `RD.names`, the components it holds.

Only `public/fx/alive.js` loads it, and only when a page asks for a live part.

## Built from

- ReactDrops at commit `a6070ba` (1 Nov 2026), plus `vetto-patch.diff`. The patch lets the Liquid Glass Logo set a second
  word in its own font (the space name in the sans after "vetto").
- `entry.tsx` here: it exposes the components as `window.RD`.

## Rebuild

```bash
git clone https://github.com/crisjavr/reactdrops external/reactdrops
git -C external/reactdrops checkout a6070ba
git -C external/reactdrops apply ../../engine/vendor-src/reactdrops/vetto-patch.diff
mkdir -p external/reactdrops-vetto && cp engine/vendor-src/reactdrops/entry.tsx external/reactdrops-vetto/
cd external/reactdrops-vetto && npm init -y && npm i esbuild gsap react react-dom
NODE_PATH=$(pwd)/node_modules npx esbuild entry.tsx --bundle --minify --format=iife --target=es2020 --jsx=automatic \
  --outfile=../../engine/public/vendor/reactdrops/reactdrops.js --define:process.env.NODE_ENV='"production"'
```

esbuild writes the components' CSS next to the script as `reactdrops.css`.

## GSAP

`public/vendor/gsap/gsap.min.js` and `MorphSVGPlugin.min.js` are GSAP 3.15.0, under GSAP's Standard "no charge"
licence (https://gsap.com/standard-license), which covers MorphSVG since 3.13. The space switch uses them.
