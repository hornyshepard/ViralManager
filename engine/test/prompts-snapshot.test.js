// Prompt snapshots: every prompt builder of lib/claude.js, called with fixed fixtures, once with Claude simulated (real
// mode, fetch stubbed, so the exact request is read) and once in demo mode. Each case's file in test/snapshots/prompts/
// holds the model and options, the exact system and user text, the cleaned answer and the demo answer. A prompt change
// shows up as a diff of these files, so it is reviewed like code. Nothing here is paid: no request leaves the process.
// After an intended prompt change: `npm run test:snapshots`, then read the diff of test/snapshots/ before committing.
// The creative playbook comes from test/fixtures/creative, so an edit to creative/ does not touch these files.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './as-feedme.js';   // the prompts run as brand 1

const FIXTURES = path.join(import.meta.dirname, 'fixtures');
const SNAP_DIR = path.join(import.meta.dirname, 'snapshots', 'prompts');
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';
Object.assign(process.env, { ANTHROPIC_API_KEY: 'sk-test', CLAUDE_RETRY_MS: '5', ENGINE_CREATIVE_DIR: path.join(FIXTURES, 'creative') });

// Claude, simulated: each request is kept, and the answers are handed out in order.
const requests = [];
const answers = [];
globalThis.fetch = async (url, opts = {}) => {
  requests.push(JSON.parse(opts.body));
  const answer = answers.length ? answers.shift() : {};
  return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(answer) }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 50 } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const claude = await import('../lib/claude.js');
// Prompts that are not in the facade (lib/claude.js), read from their owner's file.
const radarAdapt = await import('../lib/prompts/radar-adapt.js');
const learningPrompts = await import('../lib/prompts/learning.js');
const kbPick = await import('../lib/kb-pick.js');
const { modes } = await import('../lib/config.js');
// Brand 1's context is the imported kit (scripts/brand1-kit.js).
const { db } = await import('../lib/db.js');
const { importKit, brandCtx } = await import('../lib/brand-kit-store.js');
const { BRAND1_KIT } = await import('../scripts/brand1-kit.js');
importKit(db, 1, BRAND1_KIT, { mode: 'replace' });
after(() => { modes.claude = 'real'; });

// ---------------------------------------------------------------- fixtures
const BRAND = `- [strong precedent] Voice: lowercase, short, dry. YES: "the fridge is lying" NO: "Discover amazing food!"
- [experiment] Hook length: at most 8 words.
- [open] Offer: vouchers: a €5, €10 or €15 voucher at sign-up.
- [strong precedent] ICP: students and young workers in Amsterdam who order with friends.`;
const KB = [
  { id: 'adc-101', title: 'The specific beats the general', idea: 'One concrete detail sells more than an adjective.', application: 'Intro line.\n- Name one object the viewer owns.' },
  { id: 'adc-202', title: 'Open a loop', idea: 'A question the viewer needs closed.', application: '1. Ask in the first second, answer in the last.' },
];
const IMG = [{ media_type: 'image/jpeg', data: 'AAAA' }, { media_type: 'image/png', data: 'BBBB' }];
const PACK = {
  duration: 9.4, width: 1080, height: 1920, cuts: 3, cut_times: [2.1, 4.8, 7.2], avg_shot_s: 2.4, lufs: -16.2, platform: 'tiktok',
  music: { verdict: 'music under speech', floor_db: -40, median_db: -22 },
  stats: { views: 120000, likes: 9000, comments: 120, shares: 800, share_rate: 0.0067, music: 'Espresso - Sabrina Carpenter', description: 'when the group chat says anything #food' },
  creator: { median_views: 20000, sample: 30, outlier: 6 },
  sheets: { stamps: [0, 0.5, 1, 1.5, 3, 4.5, 6, 7.5], timeline: [] },
  speech: { language: 'en', words: 14, segments: [{ from: 0.2, to: 2, text: 'okay what are we eating' }, { from: 2.4, to: 4.6, text: 'anything is fine' }] },
};
const OWN_PACK = { ...PACK, stats: { ...PACK.stats, music: 'original sound - maker' }, speech: null };
const ITEM = { id: 7, url: 'https://www.tiktok.com/@maker/video/7000000000000000007', platform: 'tiktok', author_name: 'maker', title: 'when the group chat says anything',
  territory: 'Group chat chaos', mechanism: 'Relatable pain', why: 'the group chat never decides', signal: 'save' };
const STUDY = { ...ITEM, id: 8, signal: 'study' };
const LIBRARY = { ...ITEM, id: 9, platform: 'web', signal: 'library', url: 'https://cdn.example.com/ads/bitebox.jpg', title: 'Your first order, sorted' };
const IG = { ...ITEM, id: 10, platform: 'instagram', url: 'https://www.instagram.com/reel/abc/' };
const ANALYSIS_ANSWER = {
  video_summary: 'A student asks the group chat what to eat; nobody answers; she orders alone.', format_name: 'The silent group chat',
  format_definition: 'A question to friends, then silence, then a solo decision.', mechanics: 'Recognition, then a small win.',
  hook: { visual: 'a phone with the chat open', verbal: 'okay what are we eating', on_screen_text: 'me asking the group chat', why: 'everyone knows it' },
  structure: [{ t: '0-2s', block: 'hook', what: 'the question', job: 'stop the scroll' }, { t: '2-6s', block: 'setup', what: 'silence', job: 'tension' },
    { t: '6-9.4s', block: 'payoff', what: 'she orders', job: 'release' }, { t: '9s', block: 'not-a-beat', what: 'x', job: 'y' }],
  keep: 'the silence', avoid: "the creator's voice", weak_points: ['slow middle'],
  parts: { style: { summary: 'Phone video.', look: 'live video', palette: 'warm', mood: 'tired', lettering: 'white sans', production: 'one phone' },
    layout: { summary: 'Centred.', frame: '9:16 video', composition: 'person centred', sequence: '0-2 hook, 2-6 wait, 6-9 order' },
    copy: { summary: 'A question.', hook: 'me asking the group chat', lines: ['anything is fine'], cta: '', caption: 'every night', voice: 'lowercase' },
    strategy: { summary: 'Recognition.', goal: 'engagement', audience: 'students', pain: 'nobody decides', sells: 'nothing', output: 'organic, TOFU' } },
  note_check: { verdict: 'matches', comment: 'The note is right.' }, fit_score: 7, basis: 'frames, transcript',
  anatomy: { hook_type: { value: 'identity', confidence: 0.8 }, emotion: { value: 'amusement', confidence: 0.7 } },
  adaptations: [{ title: 'ignored', hook: 'ignored' }], kb_refs: ['adc-101'],
};
const ANALYSIS = { ...ANALYSIS_ANSWER, adaptations: [{ title: 'Silent chat', hook: 'the group chat went quiet', route: 'film', format: 'video' }] };
const DIRECTIONS = { style: { choice: 'keep', note: '' }, layout: { choice: 'keep', note: '' }, copy: { choice: 'mine', note: 'say the €10 voucher' },
  strategy: { choice: 'vetto', note: '' }, format: 'photo', use: 'ad' };
const MATERIAL = [{ ref: 'M1', kind: 'photo', name: 'reaction.jpg', meta: { alpha: false } }, { ref: 'M2', kind: 'video', name: 'swipe.mp4', meta: {} },
  { ref: 'M3', kind: 'audio', name: 'laugh.mp3', meta: {} }];
const GRID = { t: 1.5, regions: [{ id: 'R1', kind: 'picture', box: { x: 10, y: 20, w: 50, h: 30 } }, { id: 'R2', kind: 'text', box: { x: 5, y: 8, w: 60, h: 6 }, ink: '#FFFFFF', bg: '#000000' }] };
const PLAN = { picture: [{ id: 'R1', what: 'the photo' }], title: 'Our silent chat', idea: 'the same silence, our voucher', anchor: 'the sign-up voucher', anchor_words: '€10',
  route: 'original', still_at: 1.5, format: 'photo', hook: '', caption: 'nobody answered. €10 did.', cta: '',
  beats: [{ t: '0-2s', role: 'hook', ours: 'the chat, silent', on_screen: '' }, { t: '2-9s', role: 'payoff', ours: 'the voucher', on_screen: 'sign up, get €10' }],
  pacing: { duration_s: 9.4, cuts: 3.4, words_per_second: 1.5 }, sound: { kind: 'tiktok', name: '', note: 'its own sound' }, film_list: [{ shot: 'not kept on original' }],
  mascot: false, funnel: 'bofu', use: 'ad', why: 'the team asked', risk: '',
  media: [{ ref: 'M1', over: 'R1', start: 0, style: 'plain' }, { ref: 'm2', box: { x: 70, y: 70, w: 40 }, start: 2, end: 1, sound: true, volume: 'loud' },
    { text: 'SIGN UP', over: ['R2'], start: 0 }, { ref: 'M9' }, { ref: 'M1', position: 'top', size: 'huge' }] };
const SPRINT = { number: 2, core_message: 'Dinner, decided in one swipe.', hypothesis: 'A swipe beats a menu.', angles: JSON.stringify(['the group chat never decides', 'menus take forever']) };
const ANGLES = JSON.parse(SPRINT.angles);
const SECTIONS = ['Voice', 'Voice: hooks', 'Red line', 'ICP'];
const RADAR = [
  { id: 21, territory: 'Group chat chaos', mechanism: 'Relatable pain', why: 'it is us', title: 'when nobody picks', analysis: JSON.stringify({ format_name: 'Silent chat', format_definition: 'A question, silence.', keep: 'the silence', adaptations: [{ hook: 'the chat went quiet' }] }),
    pack: JSON.stringify({ avg_shot_s: 2.1, creator: { outlier: 4.5 }, stats: { share_rate: 0.012 } }) },
  { id: 22, territory: 'Fridge', mechanism: 'POV', why: 'the empty fridge', title: 'pov: the fridge again', analysis: null, pack: null },
];
const CONCEPT = { hook: 'Five people.\nOne order.', angle: 'the group chat never decides', angle_type: 'pain', hook_type: 'identity', awareness_stage: 'problem-aware',
  mechanism: 'Relatable pain', format: 'Skit 9s', codes_used: 'the swipe' };
const SCRIPT_ANSWER = {
  framework: 'pov', duration: 99, hook: 'Five people.\nOne order.',
  beats: [{ start: 0.2, end: 3.6, text: 'Five people. One order.' }, { start: 4, end: 8, text: 'Nobody decides.', style: 'coral' }, { start: 9, end: 8, text: 'dropped' }],
  voice: [{ start: 0.4, end: 2.2, text: 'okay who is choosing' }],
  locked: { capture: 'handheld', light: 'one warm lamp from camera-left', cast: [{ name: 'Sam', look: 'a man in his early twenties, curly dark hair, a grey hoodie' }],
    scene: { place: 'a student kitchen at night', palette: 'cream walls', props: ['a mug', 'a charger cable', 'a tea towel'] }, food: [{ name: 'fries', look: 'a paper cone of fries' }] },
  shots: [{ start: 0, end: 4, action: 'Sam waits', camera: 'medium shot, static', emotion: 'bored', uses: ['Sam'], opening: 'Sam at the counter', prompt: 'Sam drums his fingers', end_state: 'Sam at the counter' },
    { start: 4, end: 10, action: 'the fries arrive', camera: 'close-up, slow push-in', emotion: 'delighted', uses: ['Sam', 'fries'], opening: 'the cone', prompt: 'Sam leans in to the fries', end_state: 'Sam grins' }],
  prompt: 'Vertical 9:16, one continuous take.', caption: 'nobody decides. #FeedMe', cta: 'Stop scrolling. Just eat.', kb_refs: ['adc-101', 'not-offered'],
};
const PARENT = { title: 'The silent chat', beats: [{ start: 0.2, end: 3, text: 'me asking the group chat' }, { start: 3.2, end: 6, text: 'up to €15 off tonight', style: 'pink' },
  { start: 6.2, end: 8, text: 'just swipe' }], cta: 'Stop scrolling. Just eat.', caption: 'nobody answered. Get 10 euro off. #feedme #food' };
const HOOK_ONLY = { title: 'One line', beats: [{ start: 0.2, end: 2.5, text: 'nobody picks dinner' }], cta: 'just eat.', caption: 'every night #food' };
const ADAPTATION = { title: 'Silent chat', hook: 'the group chat went quiet', beats: 'hook · silence · swipe', why: 'it is every night' };
const PIECES = [{ id: 41, finished: true, ai: false }, { id: 42, finished: false, ai: true }];
const WINNING = [
  { id: 'spy:abc', brand: 'Snackly', channel: 'TIKTOK', format: 'VIDEO', categories: ['Skit', 'UGC'], title: 'group chat cannot decide', hook: 'who picks tonight?', why_winner: 'ran 30 days, top 5%', pinned: true },
  { id: 'spy:def', brand: 'Bitebox', channel: 'META_AD', format: 'IMAGE', categories: [], title: '', why_winner: '' },
];
const PATTERNS = [{ brand: 'Snackly', type: 'HOOK_TYPE', groups: [{ name: 'question', count: 4 }, { name: 'pov', count: 2 }] }];
const ADS_ANSWER = { ads: [
  { funnel: 'mofu', objective: 'App installs', angle: 'Pain', pain: 'scrolling menus forever', hook: 'one swipe and dinner is picked', primary_text: 'Swipe real dishes nearby instead of reading menus.',
    headline: 'Dinner, decided', cta_button: 'download', voucher: null, creative: { use: '#41', spark: true, safe_zone: 'middle third' }, ai_footage: false,
    anchor: 'the swipe', anchor_words: 'one swipe', test: { variable: 'hook', against: 'the organic post', metric: 'hook rate' }, based_on: ['abc', '[spy:def]', 'spy:zzz'], why_based: 'the question hook', kb_refs: ['adc-202'] },
  { funnel: 'BOFU', objective: 'sign-ups', angle: 'offer', objection: '"another delivery app?"', hook: 'x'.repeat(130), primary_text: `${'Sign up today and get a voucher for your first order with friends '.repeat(3)}`,
    headline: 'A €10 voucher when you sign up today, really', cta_button: 'Get it', voucher: 'up to 15', creative: { use: '99', brief: 'a screen recording' },
    test: { variable: 'offer', against: '1' }, based_on: [] },
  { hook: '', primary_text: 'dropped: no hook' },
  { funnel: 'BOFU', hook: 'ten euro, one swipe', primary_text: 'Get €10 at sign-up.', headline: '€10 at sign-up', voucher: '10', creative: { use: 'new', brief: 'AI footage of fries' },
    test: { variable: 'angle', against: 'ad 4' }, based_on: ['spy:abc'] },
], plan: { first: [3, 1], why: 'two hooks, one body', order: [9, 2] } };

// ---------------------------------------------------------------- the snapshot
const show = v => JSON.stringify(v, null, 2);
// The system prompt is the same for every call: it is kept once, in system.txt, and each request names it. A call with
// another system prompt shows it in full.
const SYSTEM_FILE = path.join(SNAP_DIR, 'system.txt');
let system = !UPDATE && fs.existsSync(SYSTEM_FILE) ? fs.readFileSync(SYSTEM_FILE, 'utf8').replace(/\n$/, '') : null;
function requestText(body) {
  system ??= body.system;
  const msg = body.messages?.[0]?.content;
  const blocks = Array.isArray(msg) ? msg : [{ type: 'text', text: msg }];
  const images = blocks.filter(b => b.type === 'image').map(b => b.source.media_type);
  const text = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n');
  return [`model: ${body.model}`, `max_tokens: ${body.max_tokens}`, `stream: ${body.stream === true}`, `effort: ${body.output_config?.effort || '-'}`,
    `images: ${images.length ? images.join(', ') : '-'}`, '=== system ===', body.system === system ? '(the system prompt in system.txt)'
      : Array.isArray(body.system) ? body.system.map(b => `${b.cache_control ? '(cached) ' : ''}${b.text}`).join('\n---\n') : body.system, '=== user ===', text].join('\n');
}

async function capture(run, replies = []) {
  requests.length = 0;
  answers.length = 0;
  answers.push(...replies);
  modes.claude = 'real';
  const real = await run();
  const sent = requests.splice(0);
  modes.claude = 'demo';
  const demo = await run();
  modes.claude = 'real';
  assert.equal(requests.length, 0, 'demo mode sends nothing');
  return [...sent.map((b, i) => `### request ${i + 1} of ${sent.length}\n${requestText(b)}`), '=== result ===', show(real), '=== demo result ===', show(demo)].join('\n') + '\n';
}

function matches(name, text) {
  const file = path.join(SNAP_DIR, `${name}.txt`);
  if (UPDATE) { fs.mkdirSync(SNAP_DIR, { recursive: true }); fs.writeFileSync(file, text); return; }
  assert.ok(fs.existsSync(file), `no snapshot for "${name}": run npm run test:snapshots and review the new file`);
  const want = fs.readFileSync(file, 'utf8');
  if (want === text) return;
  const a = want.split('\n'), b = text.split('\n');
  const at = a.findIndex((l, i) => l !== b[i]);
  assert.fail(`${name}: the prompt changed at line ${at + 1}.\n  was: ${a[at]}\n  now: ${b[at]}\nIf the change is intended, run npm run test:snapshots and review the diff.`);
}

const cases = [];
const snap = (name, run, replies) => cases.push([name, run, replies]);

// radar: the analysis, the parts, the adaptation chat (vetto-flow)
snap('analysis-tiktok-pack', () => claude.analyzeRadarItem(ITEM, BRAND, PACK, IMG), [ANALYSIS_ANSWER]);
snap('analysis-study', () => claude.analyzeRadarItem(STUDY, BRAND, null, []), [ANALYSIS_ANSWER]);
snap('analysis-library-picture', () => claude.analyzeRadarItem(LIBRARY, BRAND, null, IMG.slice(0, 1)), [{ ...ANALYSIS_ANSWER, note_check: null }]);
snap('parts-pack', () => claude.readParts({ item: IG, analysis: ANALYSIS, pack: PACK, images: IMG }), [{ parts: ANALYSIS_ANSWER.parts }]);
snap('parts-library', () => claude.readParts({ item: LIBRARY, analysis: { structure: [] }, pack: null, images: [] }), [ANALYSIS_ANSWER.parts]);
snap('adapt-chat-simple', () => claude.adaptChat({ item: ITEM, analysis: ANALYSIS, brand: BRAND, pack: OWN_PACK, images: IMG,
  messages: [{ role: 'user', name: 'Alina', text: 'make it with our own footage, no words on screen' }] }),
[{ reply: '', plan: { ...PLAN, route: 'film', media: [], film_list: [{ shot: 'the phone on the table', framing: 'close-up', duration_s: 3, who_props: 'Alina', tip: 'daylight' }, { framing: 'no shot' }] },
  needs: [{ kind: 'film', item: 'the table shot' }, { kind: 'odd', item: 'a decision' }, { item: '' }] }]);
snap('adapt-chat-full', () => claude.adaptChat({ item: IG, analysis: ANALYSIS, brand: BRAND, pack: PACK, images: [...IMG, IMG[0]], kbNotes: KB, learnings: 'Lowercase hooks did better.',
  teamChoices: '- Dumitru kept the silent version', maxSeconds: 12, photoSeconds: 7, material: MATERIAL, materialLines: ['M1 · photo · reaction.jpg', 'M2 · video · swipe.mp4 (4 s)', 'M3 · audio · laugh.mp3'],
  grid: GRID, packImages: 2, brandKit: 'pink #FF2F89, Lilita One', reading: ANALYSIS_ANSWER.parts, directions: DIRECTIONS, own: false,
  messages: [{ role: 'user', name: 'Dumitru', text: 'Adapt it part by part.', files: ['M1'] }, { role: 'assistant', text: 'Here is the plan.', plan: { title: 'Old plan', idea: 'old', route: 'original', still_at: 1, beats: 'hook: x', media: [{ ref: 'M1' }, { text: 'HI' }] } },
    { role: 'user', name: 'Alina', text: 'put "SIGN UP" over the label and make it "just a picture"' }] }), [{ reply: 'Made it.', plan: PLAN, needs: [] }]);
// The three remixes (lib/remix.js): a first set, then "Try again" with a note after it.
const REMIX_ANSWER = { remixes: [
  { axis: 'odd', title: 'The fridge stock market', hook: 'fridge index hits an all-time low', keeps: 'the silence, then the solo order', twist: 'the group chat is a trading floor; nobody buys',
    for_whom: 'students in shared flats', why_now: 'exam weeks start', from: 'a Bloomberg ticker', avoids: 'the same chat with our logo' },
  { axis: 'brand', title: 'The swipe decides', hook: 'nobody picked. the swipe did.', keeps: 'the question, the silence', twist: 'one swipe answers the chat', for_whom: 'friends who order together',
    why_now: 'the trend is rising', from: 'Positioning', avoids: 'a logo at the end' },
  { axis: 'audience', title: 'Flat meeting', hook: 'flat meeting: who orders', keeps: 'the beats', twist: 'minutes of a flat meeting', for_whom: 'first-years', why_now: 'new flatmates', from: 'ICP', avoids: 'a generic POV' },
  { axis: 'brand', title: 'a second brand one, dropped', keeps: 'k', twist: 't' }] };
const REMIX_ARGS = { item: ITEM, analysis: ANALYSIS, brand: BRAND, pack: PACK, today: 'Thursday, 8 October 2026' };
snap('remixes', () => radarAdapt.writeRemixes({ ...REMIX_ARGS, audience: 'No audience sheet yet: start from the ICP and Audience notes in the brand notes above.\n- Meme account, for whom: students 18-24',
  account: 'Meme', references: [{ id: 72, author: 'Zgeginho', format: 'Bigger-Than-Life Chart', line: 'A tiny thing drawn as a huge chart.' }, { id: 39, author: 'NS', format: 'Ask The Stranger Next To You', line: '' }],
  teamChoices: '- Dumitru kept the silent version', crowd: '4 brands already use this format (NS, Fristi, Uber Eats, Wolt): stay away from what they did.' }), [REMIX_ANSWER]);
snap('remixes-try-again', () => radarAdapt.writeRemixes({ ...REMIX_ARGS, pack: OWN_PACK, analysis: { ...ANALYSIS, parts: ANALYSIS_ANSWER.parts }, note: 'stranger; for people over 30',
  earlier: radarAdapt.cleanRemixes(REMIX_ANSWER) }), [REMIX_ANSWER.remixes]);

// production: scripts, words over uploads, variants, headlines (vetto-production)
snap('script-concept', () => claude.writeScript({ concept: CONCEPT, brand: BRAND, duration: 10, kbNotes: KB, mascot: null, anchor: { anchor: 'the swipe', anchor_words: 'one swipe' }, learnings: 'Short hooks won.' }), [SCRIPT_ANSWER]);
snap('script-source-mascot-branded', () => claude.writeScript({ concept: CONCEPT, brand: BRAND, duration: 15, mascot: true, source: 'From a Radar save: the silent group chat.', anchor: null, branding: 'branded' }),
  [{ ...SCRIPT_ANSWER, shots: [...SCRIPT_ANSWER.shots, { start: 10, end: 15, action: 'BLOB waves', uses: ['BLOB'] }] }]);
snap('script-human-no-mascot', () => claude.writeScript({ concept: { hook: 'nobody picks' }, brand: BRAND, duration: 7, mascot: false, branding: 'human', anchor: { anchor: 'none: a human piece' } }), [{ ...SCRIPT_ANSWER, cta: '' }]);
// One of our characters named by the plan (lib/characters.js, the test's own sheets in test/fixtures/characters).
const withCharacters = run => async () => {
  const was = process.env.ENGINE_CHARACTERS_DIR;
  process.env.ENGINE_CHARACTERS_DIR = path.join(FIXTURES, 'characters');
  try { return await run(); } finally { process.env.ENGINE_CHARACTERS_DIR = was; }
};
// "Put our character in" (lib/character-swap.js): Claude reads six frames and the team's request.
const productionPrompts = await import('../lib/prompts/production.js');
const FRANK = { name: 'Frank Mey', look: 'realistic', who: 'A real, ordinary European man of about 25 with a narrow face and a long prominent nose.', style: '' };
snap('swap-video', () => productionPrompts.writeSwap({ character: FRANK, media: 'video', duration: 13, prompt: 'Frank instead of the girl, same dance', images: IMG.slice(0, 1) }),
  [{ who_replaced: 'the young woman in the white top', real_person: true, people: 1, others: 'keep', scene: 'a young woman dances on a wet street, seen from across the road.',
    pose: 'She stands in the middle, whole body in view, arms up.', framing: 'full', light: 'grey daylight, rain', notes: '', fit: '' }]);
// A video with cuts: Claude hears where, and that the person can change at a cut; it answers without `others` (all).
snap('swap-video-cuts', () => productionPrompts.writeSwap({ character: FRANK, media: 'video', duration: 10, prompt: 'Frank instead of the dancers', images: IMG.slice(0, 1), cuts: [4.1, 7.9, 9.6] }),
  [{ who_replaced: 'the dancing man', real_person: false, people: 2, scene: 'game characters dance on a rooftop at night, one after another.', pose: 'He stands in the middle, whole body in view.', framing: 'full', light: 'night, city lights behind', notes: '', fit: '' }]);
snap('script-character', withCharacters(() => claude.writeScript({ concept: CONCEPT, brand: BRAND, duration: 10, mascot: false, source: 'The team asked in the plan chat: make it with Fred May.' })),
  [{ ...SCRIPT_ANSWER, locked: { ...SCRIPT_ANSWER.locked, cast: [{ name: 'Fred May', look: 'a made-up look that is replaced' }, ...SCRIPT_ANSWER.locked.cast] },
    shots: SCRIPT_ANSWER.shots.map((s, i) => (i ? s : { ...s, uses: [...(s.uses || []), 'Fred May'] })) }]);
snap('overlay-video-adaptation', () => claude.writeOverlay({ brand: BRAND, kind: 'video', duration: 9, images: IMG, adaptation: ADAPTATION, source: 'From a Radar save.', transcript: 'okay what are we eating',
  anchor: { anchor: 'the swipe', anchor_words: 'swipe' }, kbNotes: KB, learnings: 'Lowercase won.', branding: 'light' }),
[{ title: 'Silent chat', beats: [{ start: 0.2, end: 3, text: 'the group chat went quiet' }, { start: 3.2, end: 8.5, text: 'swipe. eat.', style: 'pink' }, { start: 5, end: 5.2, text: 'too short' }, { start: 6, end: 7, text: 'four' }],
  cta: 'just eat.', caption: 'quiet. #FeedMe', fit_note: '', kb_refs: ['adc-202'] }]);
snap('overlay-photo-human', () => claude.writeOverlay({ brand: BRAND, kind: 'photo', duration: 7, images: IMG.slice(0, 1), branding: 'human' }),
  [{ title: 'Fridge', beats: [{ start: 0.1, end: 2.5, text: 'the fridge, again' }], cta: '', caption: 'again.', fit_note: '' }]);
const variant = (axis, extra = {}, parent = PARENT) => () => claude.writeVariants({ brand: BRAND, axis, count: 3, parent, kind: 'video', duration: 10, images: IMG, adaptation: ADAPTATION,
  source: 'From a Radar save.', vouchers: [10, 5], kbNotes: KB, learnings: 'Questions won.', teamChoices: '- Alina picked the deadpan one', branding: 'light', anchor: { anchor: 'the swipe' }, ...extra });
const BEATS_ANSWER = n => Array.from({ length: n }, (_, i) => ({ title: `v${i + 1}`, beats: [{ start: 0.2, end: 3, text: `new hook ${i + 1}` }, { start: 3.2, end: 8.6, text: `€15 or 20 euro ${i + 1}`, style: 'pink' }],
  cta: `get €${i + 5}`, caption: `variant ${i + 1} up to €15`, variant_note: `note ${i + 1}`, anchor: 'the swipe', anchor_words: 'swipe', kb_refs: ['adc-101'] }));
snap('variants-caption', variant('caption'), [BEATS_ANSWER(3)]);
snap('variants-hook', variant('hook'), [{ variants: [{ title: 'h1', hook: 'who decides dinner tonight in this chat of five', variant_note: 'a question' }, { title: 'h2', hook: 'me asking the group chat' }, { title: 'h3', hook: '' }] }]);
snap('variants-hook-no-words', variant('hook', { count: 2 }, { title: 'No words', beats: [], cta: '', caption: 'c' }), [[{ title: 'h1', hook: 'the chat went quiet' }, { title: 'h2', hook: 'pov: nobody picks' }]]);
snap('variants-offer', variant('offer'), [[{ title: 'o1', offer_line: 'up to €15 when you sign up', cta: 'sign up, get 10 euro', caption_line: '€10 off when you sign up.' },
  { title: 'o2', offer_line: '', cta: '', caption_line: '' }, { title: 'o3', offer_line: 'get €15', cta: 'get €15', caption_line: 'Get €15.' }]]);
snap('variants-offer-hook-only', variant('offer', { count: 2, vouchers: [15] }, HOOK_ONLY), [[{ title: 'o1', offer_line: 'get €15 at sign-up', cta: 'get €15' }, { title: 'o2', offer_line: 'x', cta: 'y' }]]);
snap('variants-pain', variant('pain', { taken: ['the group chat never decides'], note: 'try the menu pain' }), [BEATS_ANSWER(2)]);
snap('variants-tov', variant('tov', { count: 5 }), [BEATS_ANSWER(5)]);
snap('variants-style', variant('style', { count: 1, kind: 'photo' }), [BEATS_ANSWER(1)]);
snap('headlines-voucher', () => claude.writeHeadlines({ brand: BRAND, words: { headline: 'Dinner, decided', sub: 'one swipe', cta: 'Sign up', voucher: 10 }, ad: { primary_text: 'Swipe dishes nearby.' }, count: 3 }),
  [['Dinner, decided', { headline: '  One   swipe. Done. ', angle: 'short' }, { headline: 'Nobody picks? You do.' }, { headline: '' }]]);
snap('headlines-none', () => claude.writeHeadlines({ brand: BRAND, words: { headline: 'Hungry?' }, count: 9 }), [{ headlines: [{ headline: 'Swipe.', angle: 'a' }] }]);

// ads (vetto-ads)
snap('ads-winning', () => claude.suggestAds({ brand: BRAND, unit: 'THE SAVE: the silent chat\nPIECES: #41 video (finished), #42 picture', pieces: PIECES, claims: 'Say "nearby", never "fast".',
  learnings: 'Questions won.', teamChoices: '- Dumitru pinned spy:abc', kbNotes: KB, winning: WINNING, patterns: PATTERNS, count: 4 }), [ADS_ANSWER]);
snap('ads-no-library', () => claude.suggestAds({ brand: BRAND, unit: 'THE SAVE: fridge', count: 20 }), [ADS_ANSWER.ads]);

// brand: swap test, more FeedMe, account profiles, the brand brain learns (vetto-brand)
const SWAP_ITEMS = Array.from({ length: 22 }, (_, i) => ({ kind: i % 2 ? 'line' : 'concept', text: `FeedMe line ${i + 1}: feed me plz thanks`, family: i % 2 ? 'end_card' : undefined,
  format: i % 2 ? undefined : 'Static', mechanism: i % 3 ? '' : 'Relatable pain at Feed Me' }));
snap('swap-two-batches', () => claude.swapTest(SWAP_ITEMS, BRAND), [
  [{ n: 1, verdict: 'ours', anchor: 'feed me plz' }, { n: 2, verdict: 'category', who: 'another app', words: 'line 2' }, { n: 2, verdict: 'anyone' }, { n: 21, verdict: 'ours' }, { n: 'x' }],
  { items: [{ n: 1, verdict: 'anyone', who: 'a gym', words: 'line 21' }, { n: 2, verdict: 'nonsense' }] }]);
snap('rewrite', () => claude.rewriteGeneric([{ kind: 'line', text: 'Dinner, decided.', family: 'end_card', words: 'Dinner', who: 'any food app' }, { kind: 'concept', text: 'pov: hungry', format: 'Static' },
  { kind: 'line', text: 'x', family: 'odd_family' }], BRAND), [[{ n: 2, text: 'pov: you swiped', anchor: 'the swipe', anchor_words: 'swiped', changed: 'built on the swipe' }, { n: 1, text: '' }, { n: 2, text: 'second answer ignored' }]]);
const ACCT = { key: 'tiktok:snackly', name: 'Snackly', platform: 'tiktok', handle: 'snackly', ids: [11, 12, 13] };
snap('brand-profile', () => claude.brandProfile(ACCT, ['#11 | skit | "who picks?" | hook question | 40k views', '#12 | pov | "me again" | - | -'], { hook_type: [['question', 2], ['pov', 1]] }, BRAND),
  [{ summary: 'A skit account.', how_they_win: [{ claim: 'Questions first.', ids: [11, '#12', '99'], evidence: '40k' }, { claim: '' }], playbook: [{ structure: 'Q then A', how_it_goes: 'ask, wait, answer', feedme_version: 'the chat', ids: ['13'] }],
    signature: 'deadpan', never_do: 'no product shots' }]);
snap('brand-compare', () => claude.compareBrands([{ key: 'tiktok:snackly', name: 'Snackly', profile: { summary: 's', how_they_win: [{ claim: 'q' }], playbook: [{ structure: 'Q', how_it_goes: 'a' }], signature: 'd', never_do: 'n', confidence: 'thin' },
  mix: { hook_type: [['question', 2], ['pov', 1], ['list', 1], ['x', 1]] } }, { key: 'tiktok:bitebox', name: 'Bitebox', profile: {}, mix: {} }], BRAND),
[{ shared: [{ pattern: 'questions', accounts: ['tiktok:snackly', 'tiktok:nobody'] }], divergences: [{ topic: 'tone', positions: [{ account: 'tiktok:bitebox', stance: 'loud' }, { account: 'zz', stance: 'x' }] }],
  unique: [{ account: 'tiktok:snackly', move: 'deadpan' }, { account: 'zz', move: 'y' }], take: [{ move: 'the question hook', from: ['tiktok:snackly'], why_for_feedme: 'the chat' }] }]);
snap('brand-suggest', () => claude.suggestBrandUpdates({ rules: [{ id: 3, section: 'Voice', rule: 'lowercase, short', status: 'ok', yes_example: 'the fridge is lying', no_example: '' }, { id: 4, section: 'Hooks', rule: '', status: 'trying' }],
  teamChoices: '- Alina kept "the fridge is lying"\n- Dumitru changed "Discover" to "swipe"\n- What they said no to, and why: "Hooks: start with a question" (a Brand brain suggestion): every app does that',
  decided: [{ status: 'dismissed', section: 'Voice', text: 'Use emoji', why: 'not how we talk' }, { status: 'used', section: 'Hooks', text: 'Name the food first' }] }),
[[{ rule_id: 3, section: 'Voice', text: '', yes: 'swipe. eat.', no: '', why: 'kept twice', evidence: 'Alina kept it' }, { rule_id: 99, section: '', text: 'x', evidence: 'y' }, { rule_id: null, section: 'Moments', no: 'Discover food (any app)', evidence: 'Dumitru changed it' }]]);

// legacy sprints: tensions, concepts, iterations, campaign lines
snap('tensions', () => claude.groupTensions([{ id: 21, territory: 'Group chat chaos', analysis: RADAR[0].analysis, why: 'us', title: 'when nobody picks' }, { id: 22, territory: null, mechanism: 'POV', analysis: null, why: '', title: '' }], BRAND),
  [{ tensions: [{ label: 'The chat never decides', summary: 'Every night.', item_ids: [21, '22', 99], strength: 0 }, { label: '', summary: 'dropped' }] }]);
const CONCEPTS_ANSWER = [{ angle: 'THE GROUP CHAT NEVER DECIDES', hook: 'five people, one order', mechanism: 'Relatable pain', format: 'Skit 9s', codes_used: 'the swipe', anchor: 'the swipe', anchor_words: 'swipe',
  radar_item_ids: [21, 99], prescore: 9, prescore_reason: 'very FeedMe', message_link: 'decided in one swipe', rules_used: ['Voice: hooks, short', 'voice', 'Playbook note'], kb_refs: ['adc-101'],
  angle_type: 'Pain', hook_type: 'identity', awareness_stage: 'problem-aware', hook_checks: { '3_second': true, specific: 'yes' }, hook_audit: { delay: { flag: true, words: '"five people"' }, confusion: { flag: true } },
  changed: ['hook', 'visual', 'format'], kept: 'the tension' }, { hook: '' }];
snap('concepts', () => claude.generateConcepts({ sprint: SPRINT, rules: { primary_metric: 'share rate' }, angles: ANGLES, brand: BRAND, radar: RADAR, count: 3, learnings: 'Questions won.', teamChoices: '- kept the chat', kbNotes: KB, sections: SECTIONS }), [CONCEPTS_ANSWER]);
snap('concepts-no-playbook', () => claude.generateConcepts({ sprint: SPRINT, rules: null, angles: [], brand: BRAND, radar: [], count: 2, playbook: false }), [{ concepts: CONCEPTS_ANSWER }]);
snap('iterate', () => claude.generateConcepts({ sprint: SPRINT, rules: { primary_metric: 'hook rate' }, angles: ANGLES, brand: BRAND, radar: RADAR, count: 5, kbNotes: [], sections: SECTIONS, playbook: false,
  parent: { hook: 'five people, one order', mechanism: 'Relatable pain', format: 'Skit 9s', angle: ANGLES[0], angle_type: 'pain', hook_type: 'identity', awareness_stage: 'problem-aware',
    hook_audit: JSON.stringify({ delay: { flag: true, words: 'five people' }, confusion: { flag: false, words: '' } }) } }), [CONCEPTS_ANSWER]);
const LINES_ANSWER = [{ family: 'End_card', text: 'swipe. eat.', angle: 'menus take forever', message_link: 'in two words', rules_used: ['Voice'], hook_type: 'mechanism', angle_type: 'desire', why: 'short', kb_refs: ['adc-202', 'x'],
  anchor: 'the swipe', anchor_words: 'swipe' }, { family: 'nope', text: 'Dinner, decided.' }, { text: '' }];
snap('lines', () => claude.writeLines({ sprint: SPRINT, brand: BRAND, radar: RADAR, learnings: 'Short won.', teamChoices: '- kept swipe. eat.', count: 6, kbNotes: KB, sections: SECTIONS }), [LINES_ANSWER]);
snap('lines-no-playbook', () => claude.writeLines({ sprint: SPRINT, brand: BRAND, count: 3, playbook: false, angles: ['one angle'] }), [{ lines: LINES_ANSWER }]);

// The knowledge base: Claude picks the ADC notes for a task from the catalogue of its skills (lib/kb-pick.js).
const KB_CATALOGUE = [
  { id: 'STO-008', skill: 'storytelling-content', title: 'Curiozitatea din prima secundă ține publicul', idea: 'Primul cadru pune o întrebare.' },
  { id: 'CPY-006', skill: 'copywriting', title: 'Cuvintele neașteptate atrag atenția', idea: 'Un cuvânt surprinzător în titlu.' },
  { id: 'IDE-017', skill: 'creative-ideation', title: 'Clișeul folosit pe dos devine idee', idea: 'Formatul familiar, umplut cu un mesaj neașteptat.' },
];
snap('kb-pick', () => kbPick.pick(KB_CATALOGUE, { query: 'Format: Life-Event Chart Flex. A trivial moment outranks getting married.', what: 'a short vertical video script',
  slots: { 'storytelling-content': 1, copywriting: 1, 'creative-ideation': 1 }, k: 2 }), [{ ids: ['IDE-017', 'XYZ-001', 'STO-008', 'CPY-006'] }]);

// The brand scan said plainly (lib/prompts/scan.js): the lines of "What we found" at the onboarding, with REM's rules.
const scanPrompt = await import('../lib/prompts/scan.js');
const SCAN_BUNDLE = { brand: 'Cal AI', target: { domain: 'calai.app', url: 'https://calai.app' },
  evidence: [{ id: 'E22', title: 'Meta Ad Library: 894 ads, 692 active', data: { active: 692, total: 894, longestDays: 185 } }, { id: 'E9', title: 'Sitemap: 127 URLs', data: { urls: 127 } }],
  unknowns: [{ channel: 'paid_tiktok', reason: 'TikTok has no global ad library API' }] };
const SCAN_LINES = [
  { key: 'paid_meta', label: 'Meta ads', text: '692 active now, 894 in library, 1 new in 30d; longest ran 185d', evidence: ['E22'] },
  { key: 'seo', label: 'Search (SEO)', text: '127 indexed URLs, 0 programmatic families', likely: true, evidence: ['E9', 'E99'] },
  { key: 'accounts', label: 'Your accounts', text: 'TikTok @calai · Instagram @calai.app' }];
snap('scan-write', () => scanPrompt.writeScan({ bundle: SCAN_BUNDLE, lines: SCAN_LINES, guardrails: '# Evidence rules\n- Never invent numbers.' }),
  [{ verdict: 'Cal AI seems to grow mostly through Meta ads.', lines: { paid_meta: 'About 690 Meta ads are live now; one has run for six months.', seo: 'Seems small: about 130 pages Google can find.', extra: 'dropped' }, unseen: 'TikTok ads could not be checked; that does not mean there are none.' }]);

// After the team's yes and veto (Update, 26 Nov 2026): what they vetoed and confirmed goes with the lines.
snap('scan-write-team', () => scanPrompt.writeScan({ bundle: SCAN_BUNDLE, lines: SCAN_LINES.slice(1), guardrails: '# Evidence rules\n- Never invent numbers.',
  team: { vetoed: { channels: ['Meta ads'], people: ['Alex Stranger'], posts: 2, examples: ['X by Alex Stranger (@alexstranger): We raised', 'Reddit: a thread with the same two words'] }, kept: ['Search (SEO)'] } }),
  [{ verdict: 'Cal AI shows little paid activity the team recognises.', lines: { seo: 'Seems small: about 130 pages Google can find.' }, unseen: 'TikTok ads could not be checked.' }]);

// The Design MCP's three calls (lib/prompts/design.js, 7 Dec 2026): the review of a page, the plan, the blind critic.
const designPrompt = await import('../lib/prompts/design.js');
const { parsePageInput } = await import('../lib/design-input.js');
const { designQuestions } = await import('../lib/design-questions.js');
const DESIGN_PAGE = parsePageInput({ url: 'https://brand.example/pricing', viewport: { width: 1440, height: 900 },
  tokens: { colours: [{ value: '#111111', role: 'text' }, { value: '#fafafa', role: 'background' }, { value: '#ff5a36', role: 'accent' }],
    fonts: [{ family: 'Inter', role: 'body', weights: [400, 700] }], spacing: [8, 16, 24], radii: [4] },
  sections: [{ id: 'hero', kind: 'hero', heading: 'Coffee, roasted every week', text: 'Small batches for small cafes.', ctas: [{ label: 'Shop now', href: '/shop' }, { label: 'Learn more' }], images: [{ src: '/img/hero.jpg', alt: 'A roaster at work' }] },
    { id: 'plans', kind: 'pricing', heading: 'Plans', text: 'Three plans, one price each.' }],
  screenshots: [{ section: 'hero', image: 'data:image/png;base64,AAAA' }], answers: { page_for: { pick: ['sell'] }, page_wrong: { pick: ['dated', 'mobile'] }, sell: { pick: ['product'] } } }).input;
const DESIGN_FINDINGS = [{ id: 'f1', gate: 'brief', section: 'hero', issue: 'Two actions of the same weight compete on the first screen.', severity: 'high', evidence: ['hero', 'Shop now'] }];
snap('design-review', () => designPrompt.askReview({ input: DESIGN_PAGE, questions: designQuestions(), images: [{ media_type: 'image/png', data: 'AAAA' }] }),
  [{ summary: 'The first screen has two equal actions.', findings: [{ gate: 'brief', section: 'hero', issue: 'Two actions of the same weight compete.', severity: 'high', evidence: ['hero', 'Shop now'] }] }]);
snap('design-plan', () => designPrompt.askPlan({ input: DESIGN_PAGE, findings: DESIGN_FINDINGS, questions: designQuestions(), look: 'keep', request: '', last: null }),
  [{ changes: [{ finding: 'f1', section: 'hero', change: 'Make Shop now the one filled button.', why: 'One action leads the eye.' }], keep: ['Coffee, roasted every week'], tokens: { colours: [], fonts: [] } }]);
snap('design-plan-bold-revision', () => designPrompt.askPlan({ input: DESIGN_PAGE, findings: DESIGN_FINDINGS, questions: designQuestions(), look: 'bold', request: 'Make the headline bigger',
  last: { changes: [{ finding: 'f1', section: 'hero', change: 'Make Shop now the one filled button.' }] } }),
  [{ changes: [{ finding: 'request', section: 'hero', change: 'Set the headline at 72 px.', why: 'The person asked.' }], keep: [], tokens: { colours: [{ value: '#ff5a36', role: 'accent', why: 'One strong accent.' }], fonts: [] } }]);
snap('design-critic', () => designPrompt.askCritic({ input: DESIGN_PAGE, questions: designQuestions(), images: [{ media_type: 'image/png', data: 'AAAA' }, { media_type: 'image/png', data: 'BBBB' }] }),
  [{ scores: { one_job: 4, audience: 3, idea: 3, not_templated: 3, craft: 4, phone: 4 }, verdict: 'revise', notes: 'The headline is clear but the page looks like a template.' }]);

// The campaign room (lib/prompts/campaign.js): each step of the fixed structure from one room, the idea step's two parts.
const campaignPrompts = await import('../lib/prompts/campaign.js');
const ROOM = { brand: BRAND, kit: '- Colours (brand book p. 8-9): cream #FCF1D4, ink #16100C, pink #FF2F89.', learnings: '- post format = POV: share rate 1.20% over 3 posts (12,000 views)',
  teamChoices: '- What they said no to, and why: No to "Route B: the fridge confession" (a campaign route): too much like an ad.', today: '2026-10-26',
  goal: 'FeedMe app downloads, 2026-10-01 to 2026-10-31: 240 of 1,500 typed so far.', people: ['Dumitru', 'Alina'], skipped: [],
  proof: '#41 "nobody picks dinner in this flat". Hongry Royalty (TikTok), posted 20 Oct 2026: 12,400 views · 900 likes · 40 comments · 210 shares · 80 saves (shares 1.69% of views).\nFormat: POV.\nThe team marked it "it worked" (Alina, 26 Oct 2026): the line, the format. Their note: "people tagged their flatmates".',
  proofLine: '"nobody picks dinner in this flat"', feelings: '- Group chat chaos: nobody decides what to eat',
  finalTest: 'Would you send this to your group chat without feeling used by a brand?' };
const STEPS_SO_FAR = 'STEP 1. PROOF (approved by Alina):\n- What worked: Line: "nobody picks dinner" (210 shares)\n\nSTEP 2. OBJECTIVE (a draft, not approved yet):\n- KPI: downloads';
const CAMPAIGN_SLOTS = [{ key: 'ads', label: 'Paid ads', what: 'Paid ads on TikTok and Meta.' }, { key: 'organic', label: 'Organic series', what: 'More posts on our accounts.' },
  { key: 'statics', label: 'Banners and statics', what: 'Static ads and banners.' }, { key: 'merch', label: 'Merch', what: 'A drop, unlocked by a code from the FeedMe app.' }];
const step = (name, extra = {}) => () => campaignPrompts.writeStep({ step: name, room: { ...ROOM, steps: name === 'proof' ? '' : STEPS_SO_FAR }, kbNotes: KB, ...extra });
snap('campaign-proof', step('proof'), [{ summary: 'A POV about a flat that never decides.', numbers: '1.7% shared: high for its views.',
  worked: [{ part: 'Line', what: '"nobody picks dinner"', evidence: '210 shares' }, { part: 'mood', what: 'deadpan', evidence: '' }, 'the format'], keep: ['the line', 'the flat'], unknown: 'a second account', kb_refs: ['adc-101', 'zz-9'], risk: '' }]);
snap('campaign-objective', step('objective'), [{ problem: 'People like the posts and do not download.', kpi: 'Downloads', target: '300 downloads', budget_eur: '€150', start: '2026-10-27', end: '27 Oct', debrief: '2026-11-03', why: 'the month\'s proof', kb_refs: [], risk: 'one week is short' }]);
snap('campaign-insight', step('insight', { note: 'make it about flatmates, not friends' }), [{ truth: '"we all want to eat together, nobody wants to choose"', tension: 'company against choosing', evidence: 'the tags', avoid: 'hungry? order now', kb_refs: ['adc-202'] }]);
snap('campaign-strategy', step('strategy'), [{ audience: 'flatmates at 8 pm', benefit: 'dinner decided', effect: 'they open the app together', reason: 'group ordering', tone: 'dry' }]);
snap('campaign-brief', step('brief'), [{ title: 'Dinner, decided', problem: 'p', audience: 'a', insight: 'i', message: 'the flat swipes, dinner is decided', reason: 'group ordering', tone: 'dry',
  mandatories: ['the €10 voucher, as "your €10 voucher is there when you create an account"', { what: 'no "up to"' }], kpi: '300 downloads', budget: '€150', timing: 'one week' }]);
snap('campaign-channels', step('channels', { slots: CAMPAIGN_SLOTS, skipped: ['organic'] }), [{ slots: {
  ads: { role: 'MOFU: the post\'s viewers to downloads', message: 'the flat swipes', format: 'the POV with a Download end card', kpi: 'downloads', cost_eur: '100', owner: 'alina' },
  statics: { role: 'BOFU', message: '€10 when you create an account', format: '4:5', kpi: 'vouchers used', cost_eur: 0, owner: 'Marino' },
  merch: { role: 'love', message: 'a keepsake', format: 'tee', kpi: 'drop reservations', cost_eur: 40, owner: 'Dumitru', product: 'hoodie', line: 'nobody picks. the swipe does.' } }, kb_refs: ['adc-101'] }]);
snap('campaign-measurement', step('measurement', { slots: CAMPAIGN_SLOTS }), [{ per_slot: { ads: { kpi: 'downloads', target: '200', tracking: 'App Store ct' }, merch: { kpi: 'reservations', target: '50', tracking: '?utm=c1' } },
  timeline: [{ when: '2026-10-27', what: 'start' }, 'Day 3: kill or scale', { when: '', what: '' }], budget: { ads: '100', statics: 0, merch: 'x' }, debrief: '2026-11-03' }]);
const IDEAS_ANSWER = { ideas: [{ lens: 'Insight', title: 'The flat meeting', idea: 'Minutes of a flat meeting where nobody picks.', extends: 'the line' }, { lens: 'stunt', title: 'Swipe night', idea: 'One night, one flat, one swipe.', extends: 'the flat' },
  { lens: 'nonsense', title: 'x', idea: 'an idea with an unknown lens', extends: '' }, { lens: 'community', title: 'no idea' }], kb_refs: ['adc-202'] };
snap('campaign-diverge', () => campaignPrompts.divergeIdeas({ room: { ...ROOM, steps: STEPS_SO_FAR }, kbNotes: KB, note: 'stranger' }), [IDEAS_ANSWER]);
snap('campaign-converge', () => campaignPrompts.critiqueIdeas({ room: { ...ROOM, steps: STEPS_SO_FAR }, ideas: [{ lens: 'insight', title: 'The flat meeting', idea: 'Minutes.', extends: 'the line' }, { lens: 'stunt', title: 'Swipe night', idea: 'One night.', extends: '' }], kbNotes: KB }),
  [{ scores: [{ n: 1, strategy: 5, stands_out: 4, brand: '4', group_chat: 'yes', feasible: 5, note: 'cheap' }, { n: 2, strategy: 9, stands_out: 0, brand: 3, group_chat: false, feasible: 2 }, { n: 7, strategy: 1 }],
    routes: [{ from: [1, '2', 9], title: 'Flat meeting', idea: 'Every flat holds its dinner meeting; the swipe ends it.', line: 'meeting adjourned. we swiped.', extends: 'the line', why: 'the tags', risk: 'long' }, { title: 'empty' }], kb_refs: ['adc-101'], risk: '' }]);

// The marketing skills (lib/prompts/marketing.js): the store audit (aso) and the hook matrix (ad-creative). A short stand-in
// for each skill, so an edit to .agents/skills does not touch these files.
const marketingPrompts = await import('../lib/prompts/marketing.js');
const LISTING = { title: 'feedmeplzthanks', subtitle: 'Dinner’s Sorted.', description: 'Stop Scrolling. Dinner’s Sorted.', rating: 5, ratings: 4, screenshots: 5, preview_video: true,
  languages: ['EN'], version: '1.0.6', days_since_update: 19, promo: null };
snap('store-audit', () => marketingPrompts.storeAudit({ listing: LISTING, skill: '=== SKILL: aso ===\nScore the six parts.', context: '# FeedMe\nA food app in the Netherlands.' }),
  [{ tier: 'challenger', parts: [{ key: 'title', score: 3, saw: 'brand only' }, { key: 'ratings', score: 2, saw: '4 ratings' }, { key: 'visuals', score: '6' }],
    quick_wins: ['Name the voucher in the promotional text'], texts: [{ field: 'subtitle', next: 'Food delivery, picked for you', why: 'searched words' }, { field: 'promo', next: 'Up to €15 off' }],
    bigger: ['One page per account'], cannot_see: ['Conversion'] }]);
snap('hook-matrix', () => marketingPrompts.hookMatrix({ brief: 'Next FMPT2 ad: group ordering.', skill: '=== SKILL: ad-creative ===\nThree parts per hook.', context: '# FeedMe',
  audience: 'Audience context: Jane, 19, a student.', posts: [{ account: 'FMPT2', views: 1315, likes: 57, shares: 4, caption: 'Priorities' }, { account: 'FMPT2', views: 5, likes: 1, shares: 0, caption: 'We asked the questions' }] }),
  [{ segments: [{ name: 'Jane, 19', who: 'student', motivation: 'anything is fine', source: 'sheet' }], formats: [{ name: 'POV text', how: 'selfie' }, { name: 'Greenscreen', how: 'cut-out' }],
    cells: [{ segment: 0, format: 0, see: 'phone buzzing', hear: 'I said anything is fine.', read: 'dinner chat', ad_text: 'Everyone swipes, one order.', voucher: 10 },
      { segment: 0, format: 1, see: 'a poll', hear: 'Zero votes.', read: 'day 2', ad_text: 'x', voucher: 15 }, { segment: 3, format: 0 }], hypotheses: ['A beats C on 6-second views'], note: 'guesses' }]);

// The photo carousel (lib/prompts/carousel-ai.js): run as Test Brand, so the request carries its words and none of brand 1's.
const carouselPrompts = await import('../lib/prompts/carousel-ai.js');
const { withTestBrand } = await import('./fixtures/testbrand-kit.js');
const asTestBrand = run => () => withTestBrand(run);
const CAROUSEL_ITEM = { id: 3, title: 'five tools every small garden needs', why: 'a short list people save', territory: 'Spring planting', mechanism: 'Useful list' };
const CAROUSEL_REMIX = { title: 'The rake test', hook: 'one rake, four jobs', twist: 'each slide uses the rake once more', for_whom: 'people with a small garden' };
snap('carousel-cover-directions', asTestBrand(() => carouselPrompts.writeCoverDirections({ title: 'Five tools for a small garden', note: 'warmer light, no flowers',
  slides: [{ text: 'one rake, four jobs' }, { text: 'it levels soil' }, { text: 'it clears leaves' }], n: 3 })),
[{ directions: [{ prompt: 'A rake leaning on a wooden fence at dawn, low warm light.', why: 'a calm, specific object' }, { prompt: 'A rake lying across fresh soil rows, seen from above.', why: 'order is satisfying' }, { prompt: '', why: 'dropped: no picture' }] }]);
snap('carousel-inspect-image', asTestBrand(async () => ({
  plain: await carouselPrompts.inspectImage({ image: IMG[0], slideText: 'it clears leaves', background: 'a rake on a lawn with a few leaves', ctx: brandCtx() }),
  rubric: await carouselPrompts.inspectImage({ image: IMG[0], slideText: 'it clears leaves', background: 'a rake on a lawn with a few leaves', ctx: brandCtx(), rubric: true }) })),
[{ contains_text: false, contains_logo: false, contains_people: false, breaks_safety: [], matches_description: true, notes: 'a rake on grass' },
  { contains_text: false, contains_logo: true, contains_people: false, breaks_safety: [1], matches_description: true, notes: 'a logo on the handle',
    scores: { stopping_power: 6, fits_hook: 7, brand_fit: 5, text_space: 8, image_quality: 9 } }]);
snap('carousel-judge', asTestBrand(() => carouselPrompts.judgePost({ image: IMG[0], caption: 'one rake, four jobs #GardenTips' })),
[{ scores: { stopping_power: 7, fits_hook: 8, brand_fit: 6, text_space: 9, image_quality: 8 }, notes: 'a clear story with readable words' }]);
snap('carousel-daily', asTestBrand(() => carouselPrompts.writeDailyCarousel({ item: CAROUSEL_ITEM, remix: CAROUSEL_REMIX, exploration: 'autumn tidy-up' })),
[{ title: 'One rake, four jobs', caption: 'a small garden, one tool. #GardenTips', slides: [
  { text: 'one rake, four jobs', bg: 'a rake leaning on a fence at dawn' }, { text: 'it levels the soil', bg: 'fresh soil rows from above' }, { text: '', bg: 'dropped: no words' },
  { text: 'it clears the leaves', bg: 'a lawn with a few leaves' }, { text: 'it covers the seeds', bg: 'seed rows under a thin layer of soil' }, { text: 'one tool, small garden, done', bg: 'a tidy bed in soft light' }] }]);
// The learning ranker (lib/learning/predict.js), with no learned memory yet.
snap('learning-rank', asTestBrand(() => learningPrompts.rankAsk({ options: [{ key: 0, what: 'One rake, four jobs. a small garden, one tool.' },
  { key: 1, what: 'The spade test. Five spades, one winner.' }, { key: 2, what: 'Autumn tidy-up in ten minutes. New angle: Odd' }] })),
[{ options: [{ key: 0, p: 0.62, reason: 'a clear promise in the first line', features: { hook_type: 'specificity', angle_type: 'desire', framework: 'hook-demo-cta', format: 'carousel list' } },
  { key: 1, p: 0.48, reason: 'a test people like to see settled', features: { hook_type: 'curiosity', angle_type: 'proof', framework: 'problem-solution-proof', format: 'carousel test' } },
  { key: 2, p: 0.35, reason: 'a new angle, less proven', features: { hook_type: 'urgency', angle_type: 'pain', framework: 'pov', format: 'carousel' } }] }]);

for (const [name, run, replies] of cases) test(`prompt snapshot: ${name}`, async () => matches(name, await capture(run, replies)));
test('snapshot brand context is the imported kit', () => {
  assert.equal(brandCtx().identity.end_card, 'Stop scrolling. Just eat.');
});
test('prompt snapshot: the system prompt', () => {
  assert.ok(system, 'a request was made');
  matches('system', `${system}\n`);
});

// The names lib/claude.js exports, with every constant's value: the facade must keep all of them, unchanged.
test('prompt snapshot: the exports of lib/claude.js and their constants', () => {
  const lines = Object.keys(claude).sort().map(k => {
    const v = claude[k];
    return typeof v === 'function' ? `${k}: function` : `${k}: ${JSON.stringify(v)}`;
  });
  matches('exports', `${lines.join('\n')}\n`);
});

// The small helpers other files call, on fixed inputs.
test('prompt snapshot: the helpers', () => {
  const out = {
    teamBlock: [claude.teamBlock(''), claude.teamBlock('  - kept it  ')],
    anchorRule: ['human', 'light', 'branded', 'odd'].flatMap(b => [claude.anchorRule({ anchor: 'the swipe', anchor_words: 'swipe' }, { branding: b, mascot: true }), claude.anchorRule(null, { branding: b })]),
    brandingOf: [undefined, null, 'human', 'branded', 'x'].map(v => claude.brandingOf(v)),
    wantsBrandLook: [['branded'], ['light'], ['human', { campaign: true }], ['light', { campaign: true }]].map(a => claude.wantsBrandLook(...a)),
    brandLookFor: [{ branding: 'light', ad_set_id: 3 }, { branding: 'human', ad_set_id: 3 }, null].map(p => claude.brandLookFor(p)),
    originalPacing: [claude.originalPacing(PACK), claude.originalPacing(OWN_PACK), claude.originalPacing({ failed: true })],
    pacingText: [claude.pacingText(claude.originalPacing(PACK)), claude.pacingText(null), claude.pacingText({ duration_s: 3, cuts: 1, avg_shot_s: null, words: 1, words_per_second: null })],
    cleanMedia: claude.cleanMedia(PLAN.media, MATERIAL, GRID.regions),
    oneCopy: claude.oneCopy([{ ref: 'M1', over: ['R1'] }, { ref: 'M1' }, { ref: 'M2' }, { text: 'x' }]),
    cleanDeep: [claude.cleanDeep(PLAN, claude.originalPacing(PACK), KB, MATERIAL, { regions: GRID.regions }), claude.cleanDeep({ ...PLAN, hook: '' }, null, [], [], {}), claude.cleanDeep([]),
      claude.cleanDeep({ ...PLAN, route: 'film', format: 'carousel', sound: 'rain on a window', kb_refs: ['adc-101', 'zz'] }, null, KB)],
    beatSpan: ['0-2s', '2–8 s', '8.5s-10s', '3 to 5', '5-2s', 'x'].map(claude.beatSpan),
    fixVoucher: claude.fixVoucher('up to €15, or 10 euro, or €7,50 and 20€', 10),
    voucherIssues: claude.voucherIssues({ cta: 'get €10', beats: [{ text: '€100 off' }] }, 10),
    offerSlot: [claude.offerSlot([], 8), claude.offerSlot(PARENT.beats, 8), claude.offerSlot(HOOK_ONLY.beats, 8), claude.offerSlot([{ start: 0, end: 7.5, text: 'a' }], 8)],
    offerCaption: [claude.offerCaption(PARENT.caption, '€5 at sign-up.'), claude.offerCaption('no amount here. #a', 'Get €5.'), claude.offerCaption('x', '')],
    cleanOverlay: claude.cleanOverlay({ title: 't', beats: [{ start: -1, end: 99, text: 'w', style: 'coral' }], cta: 'c' }, 6, KB),
    voucherOf: [5, '10', '€15', '15 euros', 'up to 15', 20, null, 'none', '0', false, ''].map(v => claude.voucherOf(v)),
    parseJson: [claude.parseJson('```json\n{"a":1}\n```'), claude.parseJson('Here: [1, 2] done')],
  };
  assert.throws(() => claude.parseJson('no json'), claude.ClaudeError);
  matches('helpers', `${show(out)}\n`);
});
