// Round 16 (2 Nov 2026): the Lens pages' own styles (public/r16/lens.css), linked from /radar and /library only,
// versioned per start like the other page styles.
import { raw } from '../lib/html.js';

export const LENS_CSS = raw(`<link rel="stylesheet" href="/static/r16/lens.css?v=${Date.now().toString(36)}">`);
