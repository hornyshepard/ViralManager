// The hand-off (phase 3, PR F): an approved stage of the test file (lib/stages.js) changes what Vetto does next.
//   look     the approved colours and fonts go into the brand kit (kit:look), so the pieces are drawn in them; a font
//            Vetto has no file for is asked for (an upload on the brand book); the voice fills the rulebook's Voice when
//            it is still empty
//   profile  the segment the team picked goes into the kit (audience.focus), and every prompt names it (prompts/shared.js)
//   content  each approved batch becomes a batch on the Board of its account, linked to its experiment by the arm's code
// What it replaces is kept: the kit's look before it is archived in brand_settings, a batch already on the Board is left
// as it is. It never spends money and never calls a model.
import { one, run } from './db.js';
import { B } from './brand-context.js';
import { getBrandContext, saveKitGroup } from './brand-kit-store.js';
import { FACES } from './text-looks.js';
import * as board from './board.js';
import * as social from './social-accounts.js';

const str = v => typeof v === 'string' && v.trim().length > 0;
const arr = v => (Array.isArray(v) ? v : []);

export function apply(stage, body, { version, userId = null } = {}) {
  try {
    if (stage === 'look') return look(body, version);
    if (stage === 'profile') return profile(body);
    if (stage === 'content') return content(body, version, userId);
  } catch (e) {
    // the yes is saved either way; what could not be handed off is said, not thrown
    return { error: e.message || 'The hand-off did not finish.' };
  }
  return null;
}

// ---------------------------------------------------------------- look
// A colour's role in the stage is the person's words ("background", "CTA"); the kit has five roles.
const ROLES = [[/ground|background|base|paper|canvas/i, 'ground'], [/text|ink|structure|dark|type/i, 'structure'],
  [/impulse|accent|cta|primary|brand|action|highlight/i, 'impulse'], [/lift|secondary|light|surface|soft/i, 'lift']];
const roleOf = r => ROLES.find(([re]) => re.test(String(r || '')))?.[1] || 'accent';
const HEX = /^#[0-9A-F]{6}$/;
// The slot a font fills, from what the stage says it is for.
const slotOf = use => (/bold/i.test(use) ? 'reading_bold' : /display|head|title|logo|big|poster/i.test(use) ? 'display' : /read|body|text|copy|small/i.test(use) ? 'reading' : null);
const SLOTS = ['display', 'reading', 'reading_bold'];
const famKey = f => String(f || '').trim().toLowerCase();
// The faces Vetto has files for, by family; a family with several faces gives its regular one for reading and its bold
// one for reading bold, when it has them.
function inLibrary(family, slot) {
  const faces = Object.values(FACES).filter(f => famKey(f.family) === famKey(family) && !/italic/i.test(f.style));
  if (!faces.length) return null;
  const byWeight = [...faces].sort((a, b) => a.weight - b.weight);
  const f = slot === 'reading_bold' ? byWeight.at(-1) : slot === 'reading' ? byWeight.find(x => x.weight >= 400) || byWeight[0] : byWeight.at(-1);
  return { family: f.family, file: f.name };
}

function look(body, version) {
  const id = B();
  const now = getBrandContext(id).look;
  const colours = arr(body.colours).map(c => ({ hex: String(c?.hex || '').trim().toUpperCase(), c })).filter(x => HEX.test(x.hex)).slice(0, 16)
    .map(({ hex, c }) => ({ name: String(c.name || c.role || hex).slice(0, 120), hex, role: roleOf(c.role || c.name), note: String(c.role || '').slice(0, 120), look: String(c.name || '').slice(0, 120) }));
  const fonts = { ...(now.fonts || {}) };
  const set = [];
  const needed = [];
  const given = arr(body.fonts).filter(f => str(f?.name));
  const taken = new Set();
  for (const f of given) {
    const slot = slotOf(f.use) || ['display', 'reading'].find(s => !taken.has(s));
    if (!slot || taken.has(slot)) continue;
    taken.add(slot);
    const have = inLibrary(f.name, slot);
    // a file the brand uploaded for this family still counts (routes/brand-files.js)
    const uploaded = now.uploaded && famKey(now.fonts?.[slot]?.family) === famKey(f.name) && str(now.fonts?.[slot]?.file);
    if (have) { fonts[slot] = have; set.push(slot); }
    else if (!uploaded) needed.push({ family: String(f.name).trim(), slot, ask: `Upload the ${String(f.name).trim()} font file (.ttf, .otf, .woff or .woff2) on the brand book (Brand → Book), as the ${slot.replace('_', ' ')} face.` });
  }
  // a reading face with no bold of its own reads in its bold, if the library has one, or in itself
  if (set.includes('reading') && !taken.has('reading_bold')) { fonts.reading_bold = inLibrary(fonts.reading.family, 'reading_bold') || fonts.reading; set.push('reading_bold'); }
  if (!colours.length && !set.length) return { kit: 'unchanged', ...(needed.length ? { fonts_needed: needed } : {}), ...voice(body) };
  // what the kit had is kept, archived under the version that replaced it
  run('INSERT OR REPLACE INTO brand_settings (brand_id, key, value) VALUES (?, ?, ?)', id, `archive:kit:look:v${version}`, JSON.stringify(now));
  saveKitGroup(id, 'look', { ...now, ...(colours.length ? { colours } : {}), fonts });
  return { kit: 'look', colours: colours.length, fonts: set, ...(needed.length ? { fonts_needed: needed } : {}), ...voice(body) };
}

// The voice fills the rulebook's Voice section only while it is empty: the team's own rules are never overwritten.
function voice(body) {
  const v = body.voice || {};
  if (!str(v.tone)) return {};
  const id = B();
  const filled = one("SELECT COUNT(*) AS n FROM brand_rules WHERE brand_id = ? AND section = 'Voice' AND TRIM(rule) != ''", id).n;
  if (filled) return { voice: 'kept: the rulebook already has its Voice' };
  const rule = [v.tone, arr(v.says).length ? `Says: ${arr(v.says).join(', ')}.` : '', arr(v.never).length ? `Never: ${arr(v.never).join(', ')}.` : '']
    .map(x => String(x).trim()).filter(Boolean).join(' ').slice(0, 2000);
  const empty = one("SELECT id FROM brand_rules WHERE brand_id = ? AND section = 'Voice' ORDER BY position, id LIMIT 1", id);
  if (empty) run("UPDATE brand_rules SET rule = ?, status = 'to confirm' WHERE id = ? AND brand_id = ?", rule, empty.id, id);
  else {
    const pos = (one('SELECT MAX(position) AS p FROM brand_rules WHERE brand_id = ?', id)?.p || 0) + 1;
    run("INSERT INTO brand_rules (brand_id, position, section, rule, yes_example, no_example, status) VALUES (?, ?, 'Voice', ?, '', '', 'to confirm')", id, pos, rule);
  }
  return { voice: 'added to the rulebook, to confirm' };
}

// ---------------------------------------------------------------- profile
function profile(body) {
  const segs = arr(body.segments).filter(s => str(s?.name));
  const pick = segs.length === 1 ? segs[0] : segs.find(s => famKey(s.name) === famKey(body.chosen_segment));
  if (!pick) return { kit: 'unchanged', why: 'no segment was chosen (chosen_segment)' };
  const id = B();
  const now = getBrandContext(id).audience;
  const focus = [`${pick.name}: ${pick.who || ''}`.trim(), str(pick.pain) ? `what hurts: ${pick.pain}` : '', str(pick.trigger) ? `what makes them act: ${pick.trigger}` : '',
    str(pick.where) ? `where: ${pick.where}` : ''].filter(Boolean).join('; ').slice(0, 600);
  // the other segments join the kit's list if they are not there yet; the main audience is filled only when empty
  const list = [...arr(now.segments)];
  for (const s of segs) { const line = `${s.name}: ${s.who || ''}`.trim().slice(0, 600); if (!list.some(x => famKey(x).startsWith(famKey(s.name)))) list.push(line); }
  saveKitGroup(id, 'audience', { ...now, focus, segments: list.slice(0, 20), primary: str(now.primary) ? now.primary : `${pick.who || pick.name}`.slice(0, 600) });
  return { kit: 'audience', focus: pick.name };
}

// ---------------------------------------------------------------- content
const PLATFORM = [[/tiktok/i, 'tiktok'], [/insta|\big\b|reels?/i, 'instagram']];
const LEVEL = { TOFU: 'TOFU', MOFU: 'MOFU', BOFU: 'BOFU', TOF: 'TOFU', MOF: 'MOFU', BOF: 'BOFU', retention: 'BOFU' };
const slug = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
function accountFor(b) {
  const accounts = social.list();
  const handle = String(b.account || '').trim().replace(/^@/, '').toLowerCase();
  if (handle) { const a = accounts.find(x => String(x.handle || '').toLowerCase() === handle); if (a) return a; }
  const platform = PLATFORM.find(([re]) => re.test(String(b.channel || '')))?.[1];
  return platform ? accounts.find(x => x.platform === platform) || null : null;
}
function content(body, version, userId) {
  const made = [], kept = [], skipped = [];
  for (const b of arr(body.batches)) {
    const name = String(b?.name || '').trim();
    if (!name) continue;
    const key = `content:${slug(name)}`;
    const a = accountFor(b);
    if (!a) { skipped.push(`${name}: no ${b.channel || 'channel'} account on Posting → Accounts`); continue; }
    const fullKey = `${key}@${a.id}`;
    const there = board.FROM_STAGE(fullKey);
    if (there) { kept.push({ name, batch_id: there }); continue; }
    const x = board.fromPlan(a.id, { level: LEVEL[b.funnel] || 'TOFU', subject: name, angle: b.angle || '', units: arr(b.units), from: b.from, code: b.code || null, key: fullKey }, userId);
    made.push({ name, batch_id: x.id, account: a.handle ? `@${a.handle}` : a.name, code: x.code || null, units: x.units.length });
  }
  return { board: { made, ...(kept.length ? { already_there: kept } : {}), ...(skipped.length ? { skipped } : {}) }, version };
}
