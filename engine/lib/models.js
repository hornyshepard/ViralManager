// Every paid model the engine can call, once: who runs it, what it is billed by, its rate, and where the rate came from.
// The model router (lib/router.js) prices from here. Plan: research/model-router/PLAN.md (decisions of 9 Dec 2026).
// This file imports nothing, so any module can read it without a cycle.
//
// PR 1 of the router: this table is new and nothing reads it yet. The old tables still price the engine's calls
// (trace.js PRICES, flows.js VIDEO_MODELS, production.js RATES, character-swap.js RATES, voice.js RATE, real-background.js
// RATE, images.js IMAGE_USD); test/router.test.js checks they agree with this one, except the differences listed in
// KNOWN_DIFFERENCES below. PR 2 makes them read from here, and that list only shrinks.
//
// unit: what the provider bills. tokens: rate is [input, output, cache read, cache write 5 min] in USD per million
// tokens (thinking is billed as output). second, picture, character: rate is USD per unit, or per unit for each kind of
// input ({ text, image, video }) when the input changes the price.
// confirmed: the rate is on the provider's own price page. false: measured on a bill, or taken from our own scripts.

export const MODELS = {
  // ---- text: Anthropic list prices (Anthropic's model table, read 9 Dec 2026)
  'claude-haiku-5-5': { provider: 'anthropic', label: 'Claude Haiku 5.5', unit: 'tokens', rate: [0.1, 0.5, 0.01, 0.125], confirmed: true,
    source: 'Anthropic list price; 5 times this above 100k prompt tokens, not modelled', why: 'fast and exact for checking, sorting and short answers' },
  'claude-haiku-4-5': { provider: 'anthropic', label: 'Claude Haiku 4.5', unit: 'tokens', rate: [1, 5, 0.1, 1.25], confirmed: true,
    source: 'Anthropic list price', why: 'the older Haiku' },
  'claude-sonnet-5-5': { provider: 'anthropic', label: 'Claude Sonnet 5.5', unit: 'tokens', rate: [2, 10, 0.1, 2.5], confirmed: true,
    source: 'Anthropic list price', why: 'strong writing at everyday speed' },
  'claude-sonnet-5': { provider: 'anthropic', label: 'Claude Sonnet 5', unit: 'tokens', rate: [2, 10, 0.2, 2.5], confirmed: true,
    source: 'Anthropic list price', why: 'the older Sonnet' },
  'claude-opus-5-5': { provider: 'anthropic', label: 'Claude Opus 5.5', unit: 'tokens', rate: [4, 20, 0.2, 5], confirmed: true,
    source: 'Anthropic list price', why: 'the deepest thinking for strategy, profiles and comparisons' },
  'claude-fable-5-2': { provider: 'anthropic', label: 'Claude Fable 5.2', unit: 'tokens', rate: [8, 40, 0.2, 10], confirmed: true,
    source: 'Anthropic list price', why: 'the most capable model, twice the price of Opus: only where a bake-off shows a gain or the person asks' },
  // ---- text through OpenRouter (openrouter.ai/api/v1/models, read 19 Nov 2026; OpenRouter's own usage.cost wins when it comes)
  'anthropic/claude-haiku-5.5': { provider: 'openrouter', label: 'Claude Haiku 5.5 (OpenRouter)', unit: 'tokens', rate: [0.1, 0.5, 0.01, 0.125], confirmed: true,
    source: 'OpenRouter model list', why: 'the one model every text call uses when OpenRouter is on' },

  // ---- pictures
  'google/nano-banana-pro': { provider: 'cloudflare', label: 'Nano Banana Pro', unit: 'picture', rate: 0.14, confirmed: true,
    source: 'its Cloudflare model page: about 0.13-0.15 USD for a 1K or 2K picture (lib/production.js RATES.image)', why: 'one picture with everything else kept' },
  'black-forest-labs/flux-3-image-klein': { provider: 'openrouter', label: 'Flux 3 Klein', unit: 'picture', rate: 0.02, confirmed: false,
    source: 'OpenRouter lists 0.011 USD at 1.5K; 0.02 is lib/images.js IMAGE_USD, the estimate for the cap', why: 'carousel and cover pictures' },

  // ---- video, per second at 720p
  // short: the key a plan's cost stop already stores for these (lib/flows.js VIDEO_MODELS, decisions "flow_model")
  'bytedance/seedance-2.0': { short: 'seedance-2.0', provider: 'cloudflare', label: 'Seedance 2.0', unit: 'second', rate: { text: 0.15, image: 0.15 }, confirmed: false,
    source: 'studio.py and production/hypit gate.js; no rate on its Cloudflare page (to confirm from the first real bill)', why: 'the best Seedance: the most detail and the steadiest motion' },
  'bytedance/seedance-2.0-fast': { short: 'seedance-2.0-fast', provider: 'cloudflare', label: 'Seedance 2.0 fast', unit: 'second', rate: { text: 0.12, image: 0.12 }, confirmed: true,
    source: 'its Cloudflare model page; production/hypit gate.js', why: 'between the two' },
  'bytedance/seedance-2.0-mini': { short: 'seedance-2.0-mini', provider: 'cloudflare', label: 'Seedance 2.0 mini', unit: 'second', rate: { text: 0.09, image: 0.09, video: 0.182 }, confirmed: true,
    source: 'its Cloudflare model page (0.09 from words or pictures); 0.182 with a video as input was measured on the 60 s gameplay, 8 Oct 2026',
    why: 'cheaper, with less detail and simpler motion' },
  'kwaivgi/kling-v3-omni-video': { short: 'kling-v3-omni', provider: 'replicate', label: 'Kling V3 Omni', unit: 'second', rate: { video: 0.168 }, confirmed: false,
    source: 'measured on a Replicate bill for a swap with a video as its base (House of Errors reel, 14 Oct 2026)', why: 'keeps the moves of the clip under the character' },
  'pruna/p-video-animate': { provider: 'cloudflare', label: 'Pruna animate', unit: 'second', rate: { video: 0.03 }, confirmed: true,
    source: 'its Cloudflare model page, 8 Oct 2026', why: 'moves a checked anchor picture like the original; the face stays steadiest' },
  'pruna/p-video-replace': { provider: 'cloudflare', label: 'Pruna replace', unit: 'second', rate: { video: 0.03 }, confirmed: true,
    source: 'its Cloudflare model page, 8 Oct 2026', why: 'one call from the approved pictures; the moves follow tightly, the face can drift' },
  'bria/v-rmbg-3.0': { provider: 'cloudflare', label: 'Bria background removal', unit: 'second', rate: { video: 0.0225 }, confirmed: true,
    source: 'its Cloudflare model page; an 11 s cut-out was about 0.25 USD, 11 Oct 2026', why: 'cuts the person out of the background' },

  // ---- voice
  'inworld/tts-2': { provider: 'cloudflare', label: 'Inworld TTS-2', unit: 'character', rate: 0.000025, confirmed: true,
    source: 'its Cloudflare model page (lib/voice.js RATE)', why: 'spoken lines with the brand voice' },
};

// Where the old tables differ from this one today. Each line is fixed by a later PR of the router, never added to.
export const KNOWN_DIFFERENCES = [
  'trace.js PRICES lists Claude Sonnet 5.5 cache reads at 0.20 USD per million tokens; Anthropic lists 0.10',
  'trace.js PRICES has no claude-haiku-5-5 or claude-fable-5-2 (a call on them counts at the highest rate listed)',
  'production/hypit gate.js prices a Nano Banana Pro picture at 0.15 (0.30 at 4K); the engine at 0.14',
];

export const get = key => MODELS[key] || Object.values(MODELS).find(m => m.short === key) || null;
// The full id of a model named by its id or its short key, or null.
export const idOf = key => (MODELS[key] ? key : Object.keys(MODELS).find(k => MODELS[k].short === key) || null);

// USD per unit for one kind of input: the rate itself, or the input's own rate, or the first one listed.
export function unitRate(key, input = null) {
  const m = get(key);
  if (!m || m.unit === 'tokens') return null;
  if (typeof m.rate === 'number') return m.rate;
  return m.rate[input] ?? Object.values(m.rate)[0];
}

// The cost of a text call from its tokens (the shape of a Messages API usage), or null for a model not listed.
export function tokensUsd(key, u = {}) {
  const m = get(key);
  if (!m || m.unit !== 'tokens') return null;
  const [i, o, cr, cw] = m.rate;
  return ((u.input_tokens || 0) * i + (u.output_tokens || 0) * o + (u.cache_read_input_tokens || 0) * cr + (u.cache_creation_input_tokens || 0) * cw) / 1e6;
}
