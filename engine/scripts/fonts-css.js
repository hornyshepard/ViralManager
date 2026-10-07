// Writes public/fonts.css from the text looks' faces (lib/text-looks.js FACES): one @font-face per face, at /static/fonts.
// Run it after a face is added or changed: node scripts/fonts-css.js (test/font-kit.test.js checks the file lists them all).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/config.js';
import { FACES, fontFaceCss, EMOJI_CSS } from '../lib/text-looks.js';

const css = `/* The text looks' faces (lib/text-looks.js FACES), for pages that show a look in its own type, such as the look picker.
   One family name per face, so two weights of a family never mix. Written by scripts/fonts-css.js: do not edit by hand.
   Licences: /static/fonts/*-OFL.txt. */
${fontFaceCss(Object.keys(FACES), f => `/static/fonts/${f.name}`)}
/* Emoji inside a look's words (<span class="emj">): Noto Color Emoji, without the outline or the glow. */
${EMOJI_CSS}
`;
fs.writeFileSync(path.join(ROOT, 'public', 'fonts.css'), css);
console.log('public/fonts.css:', Object.keys(FACES).length, 'faces');
