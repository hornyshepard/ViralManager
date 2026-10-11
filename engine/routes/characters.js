// Our characters (lib/characters.js): /characters lists them, /characters/<id> shows one sheet, its pictures (which ones
// reach a model) and the pieces made with it. A first, plain version in the Option B system; vetto-design draws the final one.
// The sheets are written by vetto-brand, and Dumitru approves the pictures there: nothing here changes them.
// "Put our character in" (lib/character-swap.js): the panel on a Radar save, a clip, a piece or an upload (swapPanel), and
// the swap's own page, /characters/swaps/<id>: the instructions, the route, the cost and "Make it · $X", the anchor
// picture to approve, then the result next to the original with its checks and its manifest, and under it the optional
// "Real background" (lib/real-background.js): the original street kept under him, with its cost before the click.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { ROOT, UPLOAD_DIR } from '../lib/config.js';
import { all, json } from '../lib/db.js';
import { html, page, pageHead, chip, localTime, raw, stepBar, working, errorText, flash } from '../lib/html.js';
import { requireUser, requireAdmin, requireOwnLogin } from '../lib/auth.js';
import { spawn } from '../lib/jobs.js';
import * as characters from '../lib/characters.js';
import * as swap from '../lib/character-swap.js';
import * as production from '../lib/production.js';

export const charactersRouter = Router();
// The page's own styles, versioned by the file's time so an edit is never hidden by the browser's cache.
const CSS_FILE = path.join(ROOT, 'public', 'characters.css');
const cssVersion = () => { try { return Math.round(fs.statSync(CSS_FILE).mtimeMs).toString(36); } catch { return '0'; } };
const css = () => raw(`<link rel="stylesheet" href="/static/characters.css?v=${cssVersion()}">`);
const pictureUrl = (c, r) => `/characters/${c.id}/pictures/${encodeURIComponent(r.file)}`;
const statusChip = c => (c.status === 'approved' ? chip('ok', 'Approved') : chip('warn', 'Draft'));
const lookChip = c => chip('', characters.LOOKS[c.look]);
const usd = x => `$${(Math.round((Number(x) || 0) * 100) / 100).toFixed(2)}`;
// The picture that stands for the character on a card: its approved face, else any approved picture, else the first.
const cover = c => characters.modelRefs(c, { max: 1 })[0] || c.refs.find(r => r.exists);

// The pieces made with a character: shot lists that cast it, and pieces made from a swap.
export function piecesWith(id) {
  return all(`SELECT id, title, kind, status, created_at FROM productions WHERE script LIKE ? OR character_id = ? ORDER BY id DESC LIMIT 50`, `%"character":"${id}"%`, id);
}
const PIECE_STATUS = { done: ['ok', 'Ready'], running: ['warn', 'Being made'], writing: ['warn', 'Being written'], pictures: ['warn', 'Pictures to check'], error: ['bad', 'Stopped'], draft: ['', 'Draft'] };
const SWAP_STATUS = { preparing: ['warn', 'Reading it'], ready: ['tint', 'Ready to make'], running: ['warn', 'Being made'], anchor: ['warn', 'Anchor to check'],
  done: ['ok', 'Made'], refused: ['bad', 'Refused'], error: ['bad', 'Stopped'] };
const swapChip = s => chip(...(SWAP_STATUS[s.status] || ['', s.status]));

// Pictures with their role ("Emotions 2" when a role has several), approved or not, and whether they go with every frame.
function refList(c, refs, sent) {
  if (!refs.length) return '';
  const label = (r, i) => {
    const same = refs.filter(x => x.role === r.role);
    return `${characters.ROLE_LABEL[r.role] || r.role}${same.length > 1 ? ` ${same.indexOf(r) + 1}` : ''}`;
  };
  return html`<ul class="char-refs">${refs.map((r, i) => html`<li>
    ${r.exists ? html`<a href="${pictureUrl(c, r)}" target="_blank" rel="noopener"><img src="${pictureUrl(c, r)}" alt="${c.name}, ${label(r, i)}" loading="lazy"></a>` : html`<div class="missing">missing</div>`}
    <span class="small">${label(r, i)}</span>
    ${sent.has(r.file) ? chip('ok', 'In every frame') : r.approved && r.exists ? chip('tint', 'Approved') : chip('', 'Not approved')}</li>`)}</ul>`;
}

charactersRouter.get('/characters', requireUser, (req, res) => {
  const list = characters.list();
  const body = html`${css()}${pageHead({ title: 'Characters', lead: 'Our AI characters. Only the pictures Dumitru approved reach a model, and every piece made with them is marked AI.',
    actions: characters.ready().length ? html`<a class="button" href="/characters/put">Put one in a video or photo</a>` : '' })}
  ${list.length ? html`<div class="cards chars">${list.map(c => {
    const pic = cover(c);
    const approved = c.refs.filter(r => r.approved && r.exists).length;
    const pieces = piecesWith(c.id).length;
    return html`<a class="card char-card" href="/characters/${c.id}">
      ${pic ? html`<img class="char-cover" src="${pictureUrl(c, pic)}" alt="${c.name}" loading="lazy">` : html`<div class="char-cover none" aria-hidden="true"></div>`}
      <div class="char-body"><h2>${c.name}</h2>
        <p class="chips-row">${lookChip(c)} ${statusChip(c)}</p>
        <p class="small muted">${approved} of ${c.refs.length} picture${c.refs.length === 1 ? '' : 's'} approved · ${pieces} piece${pieces === 1 ? '' : 's'}</p>
        ${c.who ? html`<p class="small clip">${c.who}</p>` : ''}</div></a>`;
  })}</div>`
  : html`<div class="empty"><p><b>No characters yet.</b></p><p class="small">A character appears here once its sheet is in system/characters.</p></div>`}`;
  res.send(page(req, 'Characters', body));
});

// ---------------------------------------------------------------- "Put our character in"
// The panel: which character, what should happen, whether a real person is in it (ticked by default: the team says, Vetto
// does not guess), and for another creator's video one line on the open rule, with the remake as the other way.
// `source` is { kind: 'radar' | 'footage' | 'piece', ref }, or { kind: 'upload' } for a file picked here.
export function swapPanel(source, { character = null, open = true } = {}) {
  const ready = characters.ready();
  const info = source.kind === 'upload' ? swap.sourceInfo('upload') : swap.sourceInfo(source.kind, source.ref);
  const earlier = source.kind === 'upload' ? [] : swap.forSource(source.kind, source.ref);
  const pick = ready.find(c => c.id === character) || ready[0];
  const body = html`${!ready.length ? html`<p class="small muted">No character with an approved picture yet. <a href="/characters">Characters</a></p>`
    : info?.photoPost ? html`<p class="small muted">This save is a photo post: save one of its pictures and upload it on <a href="/characters/put">Put our character in</a>.</p>`
    : html`<form method="post" action="/characters/put" enctype="multipart/form-data" class="swap-form">
    <input type="hidden" name="source" value="${source.kind === 'upload' ? 'upload' : `${source.kind}:${source.ref}`}">
    <fieldset class="swap-who"><legend class="small">Who</legend>${ready.map(c => {
      const pic = cover(c);
      return html`<label class="swap-pick"><input type="radio" name="character" value="${c.id}" ${c.id === pick.id ? raw('checked') : ''} required>
        ${pic ? html`<img src="${pictureUrl(c, pic)}" alt="" loading="lazy">` : ''}<span><b>${c.name}</b><small>${characters.LOOKS[c.look]}</small></span></label>`;
    })}</fieldset>
    ${source.kind === 'upload' ? html`<label>The video or the photo <input type="file" name="file" accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp" required></label>` : ''}
    <label>What should happen <textarea name="prompt" rows="2" maxlength="600" placeholder="${pick ? `${pick.name} instead of the girl: same dance, same place` : ''}"></textarea></label>
    <label class="check"><input type="checkbox" name="real_person" value="1" checked> A real person is in it</label>
    <p class="small muted">Untick it for a game or an animation: Seedance remakes those. It does not take real people, so with a real person Vetto uses Pruna.</p>
    ${info?.otherCreator ? html`<p class="small warn-text">This is another creator's video. The rule for using it is still open (decision #2). The other way is a remake, where the model makes the moves: write "with ${pick?.name || 'our character'}" in this save's plan chat.</p>` : ''}
    <p class="small muted">Vetto reads it and writes the instructions (Claude, about $0.02), then shows the route and the cost. Nothing is generated before your yes.</p>
    <button class="primary">Write the instructions</button></form>`}
    ${earlier.length ? html`<ul class="char-pieces small">${earlier.map(s => html`<li><a href="/characters/swaps/${s.id}">${characters.get(s.character_id)?.name || s.character_id}, ${localTime(s.created_at)}</a> ${swapChip(s)}</li>`)}</ul>` : ''}`;
  return open ? html`${css()}<section class="card swap-panel" id="put-character"><h2>Put our character in</h2>${body}</section>`
    : html`${css()}<details class="card swap-panel" id="put-character"><summary><h2>Put our character in</h2></summary>${body}</details>`;
}

// Upload on the panel: a video or a photo, in the uploads under the swap's own name.
const MEDIA = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const uploadSource = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, file, cb) => cb(null, `swap-upload-${crypto.randomBytes(12).toString('hex')}${MEDIA[file.mimetype] || ''}`) }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => { const ok = Boolean(MEDIA[file.mimetype]); if (!ok) req.refusedType = true; cb(null, ok); },
});
const parseSource = v => {
  const m = /^(radar|footage|piece):(\d+)$/.exec(String(v || ''));
  return m ? { kind: m[1], ref: Number(m[2]) } : String(v || '') === 'upload' ? { kind: 'upload' } : null;
};

charactersRouter.get('/characters/put', requireUser, (req, res) => {
  const source = parseSource(req.query.source) || { kind: 'upload' };
  const info = source.kind === 'upload' ? null : swap.sourceInfo(source.kind, source.ref);
  const body = html`${pageHead({ back: ['/characters', 'Characters'], title: 'Put our character in', lead: info ? info.title : 'A video or a photo with a person: our character takes their place, and everything else stays.' })}
    ${flash(req)}${swapPanel(info ? source : { kind: 'upload' }, { character: String(req.query.character || '') })}`;
  res.send(page(req, 'Put our character in', body));
});

charactersRouter.post('/characters/put', requireUser, uploadSource.single('file'), (req, res) => {
  const source = parseSource(req.body.source);
  const back = source && source.kind !== 'upload' ? `/characters/put?source=${source.kind}:${source.ref}` : '/characters/put';
  try {
    if (req.refusedType) throw new Error('That file type is not accepted: use mp4, mov, webm, jpg, png or webp.');
    const id = swap.create({ characterId: String(req.body.character || ''), source, file: req.file?.path || null, prompt: req.body.prompt,
      realPerson: req.body.real_person === '1', userId: req.user.id });
    spawn(swap.prepare(id));
    res.redirect(`/characters/swaps/${id}`);
  } catch (e) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    res.redirect(`${back}${back.includes('?') ? '&' : '?'}err=${encodeURIComponent(e.message)}`);
  }
});

// The video or picture a model fetches while its call runs (lib/character-swap.js hosted): a random name, gone after the call.
charactersRouter.get('/swap-tmp/:name', (req, res) => {
  if (!swap.TMP_NAME.test(req.params.name)) return res.status(404).send('Not found.');
  const file = path.join(swap.TMP_DIR, req.params.name);
  if (!fs.existsSync(file)) return res.status(404).send('Not found.');
  res.set('Cache-Control', 'no-store');
  res.sendFile(file, { dotfiles: 'allow' });
});

// A swap's files, by what they are. A video with cuts has an anchor picture for each part (?piece=0, 1, …).
const anchorFor = (s, q) => (q?.piece !== undefined ? swap.anchorsOf(s).find(a => a.k === Number(q.piece)) : json(s.anchor, null)) || {};
const FILES = { source: s => s.file, input: s => s.input, anchor: (s, q) => anchorFor(s, q).file, frame: (s, q) => anchorFor(s, q).frame, result: s => s.result,
  compare: s => s.compare, start: s => s.start_strip, real: s => swap.backgroundOf(s).result, 'real-compare': s => swap.backgroundOf(s).compare, sides: s => swap.backgroundOf(s).sides };
charactersRouter.get('/characters/swaps/:id/file/:what', requireUser, (req, res) => {
  const s = swap.get(req.params.id);
  if (!s) return res.status(404).send('Not found.');
  if (['manifest', 'real-manifest'].includes(req.params.what)) {
    const manifest = req.params.what === 'manifest' ? json(s.manifest, null) : swap.backgroundOf(s).manifest;
    if (!manifest) return res.status(404).send('Not found.');
    res.set('Content-Disposition', `attachment; filename="swap-${s.id}-${req.params.what}.json"`);
    return res.type('application/json').send(JSON.stringify(manifest, null, 2));
  }
  const name = FILES[req.params.what]?.(s, req.query);
  const file = name ? path.join(UPLOAD_DIR, path.basename(name)) : null;
  if (!file || !fs.existsSync(file)) return res.status(404).send('Not found.');
  if (req.query.download) res.set('Content-Disposition', `attachment; filename="${characters.get(s.character_id)?.id || 'character'}-${s.id}${path.extname(file)}"`);
  res.sendFile(file, { dotfiles: 'allow' });
});

const media = (s, what, alt) => (s.media === 'photo' || ['anchor', 'frame', 'compare', 'start', 'real-compare'].includes(what)
  ? html`<img src="/characters/swaps/${s.id}/file/${what}" alt="${alt}" loading="lazy">`
  : html`<video src="/characters/swaps/${s.id}/file/${what}" controls playsinline preload="metadata"></video>`);

function swapPage(req, s) {
  const c = characters.get(s.character_id);
  const name = c?.name || s.character_id;
  const plan = json(s.plan, null);
  const meta = json(s.meta, {}) || {};
  const route = swap.ROUTES[s.route];
  const est = s.route ? swap.estimateOf(s) : null;
  const ready = swap.readiness(s.route ? s : null);
  const admin = req.user?.role === 'admin';
  const own = req.session?.via === 'own';
  const steps = s.route === 'animate' ? ['Instructions', 'Anchor picture', 'Video', 'Check'] : ['Instructions', s.media === 'photo' ? 'Picture' : 'Video', 'Check'];
  const at = { preparing: 0, ready: 1, refused: 1, error: s.plan ? 1 : 0, running: s.route === 'animate' && !json(s.anchor, null)?.file ? 1 : steps.length - 2, anchor: 2, done: steps.length }[s.status] ?? 0;
  const spent = production.monthSpent();
  const approve = (action, label, cost, extra = '', setUp = ready) => (!admin ? html`<p class="small muted">Dumitru approves the spend and makes it.</p>`
    : !own ? html`<p class="small muted">Approving a spend needs your own password: <a href="/account">set it</a>, then log in with it.</p>`
    : !setUp.ok ? html`<p class="small warn-text">${setUp.reason}</p>`
    : html`<form method="post" action="${action}" class="stack">${extra}
        <label class="check"><input type="checkbox" name="confirm" value="1" required> I approve spending about ${usd(cost)} from the Cloudflare credits</label>
        <button class="primary">${label} · ${usd(cost)}</button></form>`);
  const reading = plan ? html`<dl class="dl small">
      <dt>Replaces</dt><dd>${plan.who_replaced}${plan.people > 1 ? ` (${plan.people} people in the frame${plan.others === 'all' ? ', every one becomes him' : ', the others stay'})` : ''}</dd>
      ${plan.scene ? html`<dt>Scene</dt><dd>${plan.scene}</dd>` : ''}${plan.pose ? html`<dt>His first frame</dt><dd>${plan.pose}</dd>` : ''}
      <dt>Framing</dt><dd>${{ full: 'the whole body, down to the sneakers', waist: 'about waist up', close: 'the face or the shoulders' }[plan.framing]}</dd>
      ${plan.light ? html`<dt>Light</dt><dd>${plan.light}</dd>` : ''}</dl>
    ${plan.notes ? html`<p class="small warn-text">${plan.notes}</p>` : ''}${plan.fit ? html`<p class="small warn-text">${plan.fit}</p>` : ''}
    ${plan.real_person === false && s.real_person && s.media !== 'photo' ? html`<p class="small warn-text">Claude reads no real person in it (a game or an animation?). If so, untick "A real person is in it": Seedance then remakes it.</p>` : ''}
    ${plan.real_person === true && !s.real_person && s.media !== 'photo' ? html`<p class="small warn-text">Claude reads a real person in it: Seedance refuses those. Tick "A real person is in it" to use Pruna.</p>` : ''}` : '';
  const calls = json(s.calls, []) || [];
  const OUTCOME = { done: 'came back', running: 'running', refused: 'refused (not billed)', rejected: 'rejected at the start (likely not billed)', unknown: 'no answer: may have been charged' };
  const anchor = json(s.anchor, null);
  const parts = s.route === 'animate' ? swap.anchorsOf(s) : [];
  const checks = json(s.qa, null);
  const body = html`${css()}${pageHead({ back: [`/characters/${s.character_id}`, name], title: `${name} in ${s.source_title || 'a video'}`, pill: swapChip(s) })}
  ${flash(req)}${stepBar(steps, at, 'Put our character in')}
  ${['preparing', 'running'].includes(s.status) ? working({ step: s.stage || '', since: s.status === 'running' ? s.approved_at : s.created_at, cost: s.status === 'running' ? s.estimate_usd : null }) : ''}
  ${s.error ? html`<section class="card warn-card"><h2>${s.status === 'refused' ? 'Refused' : 'It stopped'}</h2><p>${errorText(s.error)}</p>
    ${s.suggest === 'animate' ? html`<form method="post" action="/characters/swaps/${s.id}/route"><input type="hidden" name="real_person" value="1"><button>Use Pruna instead</button></form>` : ''}</section>` : ''}
  <div class="grid2 char-grid">
    <section class="card"><h2>The source</h2>
      ${s.input || s.file ? html`<div class="swap-media">${media(s, s.input ? 'input' : 'source', 'The source')}</div>` : html`<p class="muted small">Getting it.</p>`}
      <p class="small muted">${s.media === 'photo' ? 'A photo' : meta.duration ? `${meta.duration_kept} s${meta.duration > meta.duration_kept + 0.1 ? ` of ${Math.round(meta.duration * 10) / 10} s` : ''}, 720p for the models` : ''}${s.source_kind === 'radar' ? html` · <a href="/radar/${s.source_ref}">the Radar save</a>` : s.source_kind === 'piece' ? html` · <a href="/productions/${s.source_ref}">the piece</a>` : ''}</p>
      ${s.other_creator ? html`<p class="small warn-text">Another creator's video: the rule for using it is still open (decision #2). The other way is a remake, where the model makes the moves: write "with ${name}" in the save's plan chat.</p>` : ''}
      ${s.prompt ? html`<p class="small"><b>Asked:</b> ${s.prompt}</p>` : ''}
    </section>
    <section class="card"><h2>What Vetto will do</h2>
      ${plan ? html`<p><b>${route?.label}</b></p><p class="small muted">${route?.why}</p>${reading}
        ${['ready', 'refused', 'error'].includes(s.status) && s.media !== 'photo' ? html`<form method="post" action="/characters/swaps/${s.id}/route" class="stack small">
          <label class="check"><input type="checkbox" name="real_person" value="1" ${s.real_person ? raw('checked') : ''}> A real person is in it</label>
          ${s.real_person ? html`<label class="check"><input type="checkbox" name="prefer" value="replace" ${s.prefer === 'replace' ? raw('checked') : ''}> Without an anchor picture: Pruna replace, from his pictures (tighter moves, the face can drift)</label>` : ''}
          <button class="quiet">Change the route</button></form>` : ''}
        ${['ready', 'refused', 'error'].includes(s.status) ? html`<details class="small"><summary>Write the instructions again</summary>
          <form method="post" action="/characters/swaps/${s.id}/rewrite" class="stack"><textarea name="prompt" rows="2" maxlength="600">${s.prompt || ''}</textarea><button class="quiet">Write again (Claude, about $0.02)</button></form></details>` : ''}`
      : html`<p class="muted small">Claude is reading it.</p>`}
    </section>
  </div>
  ${est && ['ready', 'refused', 'error'].includes(s.status) && s.plan ? html`<section class="card" id="cost"><h2>Cost</h2>
    <ul class="plain small">${est.lines.map(l => html`<li>${l.what}: ${usd(l.usd)}</li>`)}</ul>
    ${est.notes?.length ? html`<ul class="plain small muted">${est.notes.map(n => html`<li>${n}</li>`)}</ul>` : ''}
    ${est.prompt_chars ? html`<p class="small ${est.prompt_warning ? 'warn-text' : 'muted'}" data-prompt-chars="${est.prompt_chars}">${est.prompt_warning || `The prompt for ${est.prompt_for}: ${est.prompt_chars.toLocaleString('en-US')} characters.`}</p>` : ''}
    ${s.route === 'animate' && !anchor?.file ? html`<p class="small muted">The anchor picture comes first and waits for your look; the video is paid only after a second yes.</p>` : ''}
    <p class="small muted">This month: ${usd(spent)} of the ${usd(production.MONTHLY_CAP_USD)} production cap. A cap of its own for the characters is not decided yet.</p>
    ${approve(`/characters/swaps/${s.id}/make`, 'Make it', s.route === 'animate' && !anchor?.file ? est.usd : est.usd)}</section>` : ''}
  ${s.status === 'anchor' && anchor ? html`<section class="card" id="anchor"><h2>The anchor picture${parts.length > 1 ? 's' : ''}</h2>
    <p class="small muted">${parts.length > 1 ? `${name} in the first frame of each part, after each cut. Each part is animated from its own` : `${name} in the first frame of this scene. The video is animated from it`}, so check the face, the outfit, his size and the light.</p>
    ${(parts.length > 1 ? parts : [{ k: null, at: anchor.at }]).map(a => html`${a.k !== null ? html`<h3 class="small">Part ${a.k + 1}, ${Math.round(a.start * 10) / 10}-${Math.round(a.end * 10) / 10} s</h3>` : ''}
    <div class="swap-pair"><figure><img src="/characters/swaps/${s.id}/file/frame${a.k !== null ? `?piece=${a.k}` : ''}" alt="The original frame" loading="lazy"><figcaption class="small">The original, ${a.at} s</figcaption></figure>
      <figure><img src="/characters/swaps/${s.id}/file/anchor${a.k !== null ? `?piece=${a.k}` : ''}" alt="The anchor picture" loading="lazy"><figcaption class="small">With ${name}</figcaption></figure></div>
    ${admin && own && ready.ok ? html`<form method="post" action="/characters/swaps/${s.id}/anchor/redo" class="stack small">${a.k !== null ? html`<input type="hidden" name="piece" value="${a.k}">` : ''}<label class="check"><input type="checkbox" name="confirm" value="1" required> I approve about ${usd(swap.RATES.image)} for a new picture</label><button class="quiet">Redo the anchor picture${a.k !== null ? ` of part ${a.k + 1}` : ''} · ${usd(swap.RATES.image)}</button></form>` : ''}`)}
    ${approve(`/characters/swaps/${s.id}/anchor`, 'Looks good, make the video', est?.usd || 0)}
  </section>` : ''}
  ${s.status === 'done' ? html`<section class="card" id="result"><h2>Result</h2>
    <div class="swap-pair"><figure>${media(s, 'input', 'The original')}<figcaption class="small">The original</figcaption></figure>
      <figure>${media(s, 'result', `With ${name}`)}<figcaption class="small">With ${name}${s.media === 'photo' ? '' : ', the original sound, 1080 wide'}</figcaption></figure></div>
    <p><a class="button" href="/characters/swaps/${s.id}/file/result?download=1">Download</a>
      ${s.production_id ? html`<a class="button" href="/productions/${s.production_id}">Open the piece #${s.production_id}</a>`
      : html`<form method="post" action="/characters/swaps/${s.id}/piece" class="inline"><button class="primary">Make a piece from it</button></form>`}</p>
    <p class="small muted">A piece from it gets the words and the render of an upload (free), is marked AI, and its AI label starts ticked when it is posted.</p>
    ${checks ? html`<h3>Checks</h3>${checks.hints?.length ? html`<ul class="small">${checks.hints.map(h => html`<li><b>${h.what}</b> ${h.fix}</li>`)}</ul>` : html`<p class="small">No technical hint.</p>`}
      <ul class="plain small">${(checks.checks || []).map(x => html`<li>${chip(x.status === 'pass' ? 'ok' : x.status === 'fail' ? 'bad' : x.status === 'warn' ? 'warn' : '', x.name)} ${x.note}</li>`)}</ul>` : ''}
    <figure class="swap-wide">${media(s, 'compare', 'The original over the result, at the same moments')}<figcaption class="small">Top: the original. Bottom: with ${name}. Same moments.</figcaption></figure>
    ${s.start_strip ? html`<figure class="swap-wide">${media(s, 'start', 'The first second')}<figcaption class="small">The first second, where the old clothes can stay.</figcaption></figure>` : ''}
    <p class="small muted">AI: yes · human review: pending · <a href="/characters/swaps/${s.id}/file/manifest">the manifest</a></p></section>` : ''}
  ${realBackground(s, { name, approve, spent })}
  ${calls.length ? html`<section class="card small"><h2>Paid calls</h2><ul class="plain">${calls.map(x => html`<li>${x.step}: ${x.model}, about ${usd(x.usd)}, ${OUTCOME[x.outcome] || x.outcome}</li>`)}</ul>
    <p class="muted">Paid so far: about ${usd(s.paid_usd)} at published rates. The real figure is in the Cloudflare dashboard.</p></section>` : ''}`;
  const bg = swap.backgroundOf(s);
  const waiting = ['preparing', 'running'].includes(s.status) || bg.status === 'running' || (s.status === 'done' && s.media === 'video' && !bg.check);
  return page(req, `${name} in a ${s.media || 'video'}`, body, { refresh: waiting ? 4 : 0 });
}

// "Real background": offered on a finished video when the camera stands still. The cost before the click, Dumitru's yes,
// then the three side by side (the original, without, with), the checks in numbers, and both versions kept.
const checkChip = x => chip(x.status === 'pass' ? 'ok' : x.status === 'fail' ? 'bad' : x.status === 'warn' ? 'warn' : '', x.name);
function realBackground(s, { name, approve, spent }) {
  if (s.status !== 'done' || s.media !== 'video') return '';
  const bg = swap.backgroundOf(s);
  const offer = swap.backgroundOffer(s);
  const what = html`<p class="small muted">The model redraws the whole background, and that is what shows as AI. This keeps the original street or room, frame by frame, and puts only ${name} over it. The result above stays: you get both, next to each other, and choose.</p>`;
  let inner;
  if (bg.status === 'running') {
    inner = html`${working({ step: bg.stage || '', since: bg.approved_at, cost: bg.estimate_usd, label: 'Keeping the real background' })}`;
  } else if (bg.status === 'done') {
    const checks = bg.qa || {};
    inner = html`<div class="swap-pair trio"><figure>${media(s, 'input', 'The original')}<figcaption class="small">The original</figcaption></figure>
        <figure>${media(s, 'result', `${name}, the background redrawn`)}<figcaption class="small">Without: the model's background</figcaption></figure>
        <figure>${media(s, 'real', `${name} on the original street`)}<figcaption class="small">With: the original street</figcaption></figure></div>
      <p><a class="button" href="/characters/swaps/${s.id}/file/real?download=1">Download this version</a>
        ${bg.production_id ? html`<a class="button" href="/productions/${bg.production_id}">Open the piece #${bg.production_id}</a>`
        : html`<form method="post" action="/characters/swaps/${s.id}/piece" class="inline"><input type="hidden" name="version" value="real"><button class="primary">Make a piece from this version</button></form>`}</p>
      <h3>Checks</h3>${checks.hints?.length ? html`<ul class="small">${checks.hints.map(h => html`<li><b>${h.what}</b> ${h.fix}</li>`)}</ul>` : html`<p class="small">No technical hint.</p>`}
      <ul class="plain small">${(checks.checks || []).map(x => html`<li>${checkChip(x)} ${x.note}</li>`)}</ul>
      <figure class="swap-wide">${media(s, 'real-compare', 'The original, without and with the real background, at the same moments')}<figcaption class="small">Top: the original. Middle: without. Bottom: with the original street. Same moments.</figcaption></figure>
      ${bg.sides ? html`<figure class="swap-wide"><video src="/characters/swaps/${s.id}/file/sides" controls playsinline preload="metadata"></video><figcaption class="small">The three playing together, with the sound.</figcaption></figure>` : ''}
      <p class="small muted">AI: yes · human review: pending · <a href="/characters/swaps/${s.id}/file/real-manifest">its manifest</a></p>`;
  } else if (offer.checking) {
    inner = html`<p class="small muted">Checking whether the camera stands still (free).</p>`;
  } else if (!offer.offered) {
    inner = offer.reason ? html`<p class="small muted">${offer.reason}</p>` : '';
  } else {
    const est = offer.estimate;
    inner = html`${what}
      ${bg.error ? html`<p class="small warn-text">${bg.status === 'refused' ? '' : 'It stopped: '}${errorText(bg.error)}</p>` : ''}
      <ul class="plain small">${est.lines.map(l => html`<li>${l.what}: ${usd(l.usd)}</li>`)}</ul>
      ${est.kept.original ? html`<p class="small muted">The cut-out of the original is paid already and kept.</p>` : ''}
      ${!est.lines.length ? html`<p class="small muted">Both cut-outs are kept: putting it together again is free.</p>` : ''}
      <p class="small muted">Then, free on this machine: the clean street, ${name} over it, the original sound, the checks. Still AI: his face and body; his colours are not relit to the street.</p>
      <p class="small muted">This month: ${usd(spent)} of the ${usd(production.MONTHLY_CAP_USD)} production cap.</p>
      ${approve(`/characters/swaps/${s.id}/background`, 'Keep the real background', est.usd, '', offer.ready)}`;
  }
  if (!inner) return '';
  return html`<section class="card" id="real-background"><h2>Real background</h2>${inner}</section>`;
}

charactersRouter.get('/characters/swaps/:id', requireUser, (req, res, next) => {
  const s = swap.get(req.params.id);
  if (!s) return next();
  // A video finished before the real background existed: its free camera check, once.
  if (s.status === 'done' && s.media === 'video' && !swap.backgroundOf(s).check && !swap.checkingCamera(s.id)) spawn(swap.checkCamera(s.id));
  res.send(swapPage(req, s));
});
const backTo = (res, id, msg, bad = false, hash = '') => res.redirect(`/characters/swaps/${id}?${bad ? 'err' : 'ok'}=${encodeURIComponent(msg)}${hash}`);
const act = fn => (req, res) => {
  const id = Number(req.params.id);
  try { const msg = fn(id, req); backTo(res, id, msg); } catch (e) { backTo(res, id, e.message, true); }
};
const confirmed = req => { if (req.body?.confirm !== '1') throw new Error('Tick the box to approve the spend.'); };

charactersRouter.post('/characters/swaps/:id/route', requireUser, act((id, req) => {
  const route = swap.setRoute(id, { realPerson: req.body.real_person === '1', prefer: req.body.prefer === 'replace' ? 'replace' : null });
  return `Route: ${swap.ROUTES[route].label}. The cost is updated.`;
}));
charactersRouter.post('/characters/swaps/:id/rewrite', requireUser, act((id, req) => {
  const s = swap.get(id);
  if (!s || ['preparing', 'running', 'anchor'].includes(s.status)) throw new Error('Wait for it to finish first.');
  spawn(swap.prepare(id, { prompt: req.body.prompt }));
  return 'Claude is writing the instructions again.';
}));
charactersRouter.post('/characters/swaps/:id/make', requireUser, requireAdmin, requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.make(id, req.user.id));
  return 'Making it. The page updates by itself.';
}));
charactersRouter.post('/characters/swaps/:id/anchor', requireUser, requireAdmin, requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.approveAnchor(id, req.user.id));
  return 'Making the video from the anchor picture. The page updates by itself.';
}));
charactersRouter.post('/characters/swaps/:id/anchor/redo', requireUser, requireAdmin, requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.redoAnchor(id, req.user.id, { piece: req.body.piece ?? null }));
  return 'Making a new anchor picture.';
}));
charactersRouter.post('/characters/swaps/:id/background', requireUser, requireAdmin, requireOwnLogin, act((id, req) => {
  confirmed(req);
  spawn(swap.makeBackground(id, req.user.id));
  return 'Keeping the real background. The page updates by itself.';
}));
charactersRouter.post('/characters/swaps/:id/piece', requireUser, async (req, res) => {
  const id = Number(req.params.id);
  try {
    const pid = await swap.makePiece(id, req.user.id, { version: req.body?.version === 'real' ? 'real' : 'model' });
    spawn(production.runUpload(pid));
    res.redirect(`/productions/${pid}?ok=${encodeURIComponent('A piece from it: Claude is writing the words, then it renders. It is marked AI.')}`);
  } catch (e) { backTo(res, id, e.message, true); }
});

charactersRouter.get('/characters/:id', requireUser, (req, res, next) => {
  const c = characters.get(req.params.id);
  if (!c) return next();
  const pieces = piecesWith(c.id);
  const swaps = swap.forCharacter(c.id);
  const sent = new Set(characters.modelRefs(c).map(r => r.file));
  const approved = c.refs.filter(r => r.approved && r.exists).length;
  const pictures = c.refs.filter(r => characters.PICTURE_ROLES.includes(r.role));
  const sheets = c.refs.filter(r => !characters.PICTURE_ROLES.includes(r.role));
  const body = html`${css()}${pageHead({ back: ['/characters', 'Characters'], title: c.name, pill: html`${lookChip(c)} ${statusChip(c)}`, lead: c.who,
    actions: characters.usable(c) ? html`<a class="button" href="/characters/put?character=${c.id}">Put ${c.name} in a video or photo</a>` : '' })}
  ${c.problems.length ? html`<section class="card warn-card"><h2>Check the sheet</h2><ul class="small">${c.problems.map(p => html`<li>${p}</li>`)}</ul>
    <p class="small muted">A picture with a problem is not sent to a model.</p></section>` : ''}
  <div class="grid2 char-grid">
    <section class="card"><h2>The sheet</h2>
      <dl class="dl">
        <dt>Look</dt><dd>${characters.LOOKS[c.look]}</dd>
        ${c.outfit ? html`<dt>Outfit</dt><dd>${c.outfit}</dd>` : ''}
        ${c.style ? html`<dt>Style</dt><dd>${c.style}</dd>` : ''}
        ${c.must_keep.length ? html`<dt>Always</dt><dd><ul class="plain">${c.must_keep.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
        ${c.never.length ? html`<dt>Avoid</dt><dd><ul class="plain">${c.never.map(x => html`<li>${x}</li>`)}</ul></dd>` : ''}
        <dt>Status</dt><dd>${c.status === 'approved' ? `Approved${c.approved_by ? ` by ${c.approved_by}` : ''}${c.approved_at ? `, ${c.approved_at}` : ''}` : 'Draft: not approved yet'}</dd>
        <dt>AI</dt><dd>Yes. Every piece made with ${c.name} carries the AI label.</dd>
      </dl>
      ${c.precedents.length ? html`<h3>What worked in frame</h3><ul class="small plain">${c.precedents.map(x => html`<li>${x}</li>`)}</ul>` : ''}
      <p class="small muted">In a plan: write "with ${c.name}" in the plan chat or a remix. ${c.name} joins the fixed cast, with the pictures marked "In every frame" in each frame that shows him.</p>
    </section>
    <section class="card"><h2>Pictures</h2>
      <p class="small muted">${!approved ? 'None approved yet, so nothing is generated with this character.'
        : `${approved} of ${c.refs.length} approved. Only approved pictures reach a model, and by default only those that say who he is (${sent.size}): they go with every frame that shows him. The other sheets are for the team, or for a frame that asks for one.`}</p>
      ${refList(c, pictures, sent)}
      ${sheets.length ? html`<h3>Reference sheets</h3>${refList(c, sheets, sent)}` : ''}
    </section>
  </div>
  <section class="card"><h2>Pieces made with ${c.name}</h2>
    ${pieces.length ? html`<ul class="char-pieces">${pieces.map(p => html`<li><a href="/productions/${p.id}">#${p.id} ${p.title || 'Untitled'}</a>
      ${chip(...(PIECE_STATUS[p.status] || ['', p.status]))}<span class="small muted">${localTime(p.created_at)}</span></li>`)}</ul>`
    : html`<p class="muted small">None yet.</p>`}
    ${swaps.length ? html`<h3>Put in a video or photo</h3><ul class="char-pieces">${swaps.map(s => html`<li><a href="/characters/swaps/${s.id}">${s.source_title || 'a video'}</a>
      ${swapChip(s)}<span class="small muted">${localTime(s.created_at)}</span></li>`)}</ul>` : ''}
  </section>`;
  res.send(page(req, c.name, body));
});

// One of a character's pictures, only when its sheet lists it.
charactersRouter.get('/characters/:id/pictures/:file', requireUser, (req, res) => {
  const file = characters.refFile(req.params.id, req.params.file);
  if (!file) return res.status(404).send('Not found.');
  res.set('Cache-Control', 'private, max-age=300');
  // The checkout may sit under a dot folder (a worktree in .claude/): the file itself was checked against the sheet.
  res.sendFile(file, { dotfiles: 'allow' });
});
