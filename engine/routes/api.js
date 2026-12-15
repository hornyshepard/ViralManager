// The brand's API for Claude (and any agent), 25 Nov 2026: what a person does on Signal → Links and Signal → Experiments,
// as JSON, so the three tests run through Vetto while the team works in Claude (tools/vetto-mcp wraps it as MCP tools).
// A key is a membership's own token (memberships.api_token): it names one person in one brand, so every call reads and
// writes that brand only. The key is made on Signal → Experiments ("Claude's key"); making a new one ends the old.
//   GET  /api/v1/brand                    who the key is, the brand, its money, the A/B rule
//   GET  /api/v1/links                    the tracked links with their taps;  POST /api/v1/links  a new link
// Outreach (lib/outreach.js, Stage → Outreach, 9 Dec 2026): the people a push writes to and its key messages. Vetto sends nothing.
//   GET  /api/v1/outreach                 the open lists (?archived=1: all), each with its messages, people and counts;  GET /api/v1/outreach/:id  one
//   POST /api/v1/outreach                 { name, messages: [main, …], goal?, link_code? }: a new list
//   POST /api/v1/outreach/:id             { name?, messages?, goal?, link_code?, archived? }: change it
//   POST /api/v1/outreach/:id/people      { name, outlet?, tier?, contact?, note? } or { people: [...] }: someone to write to
//   POST /api/v1/outreach/people/:id      { state: to_write|written|answered|covered|declined, on?, note? }: where they stand
// Coverage (lib/coverage.js, Signal → Coverage, 9 Dec 2026): what the press wrote, collected daily from free sources.
//   GET  /api/v1/coverage                 the list (?show=mentions|to_check|off), counts, share of voice, what is searched
//   POST /api/v1/coverage                 { url, title?, outlet?, published_on?, note? }: a pasted link (a mention)
//   POST /api/v1/coverage/settings        { on?, terms?, competitors?, feeds? }: what is searched
//   POST /api/v1/coverage/collect         collect now (free: GDELT, Google News, the alert feeds)
//   POST /api/v1/coverage/items/:id       { keep: yes|no, note? }: the person's check
//   GET  /api/v1/coverage/score           pull-through: the estimate, the last run, per message, the "lost" to check
//   POST /api/v1/coverage/score           { confirm: true }: run it, paid (Workers AI), after the person's yes on the estimate
//   POST /api/v1/coverage/scores/:id      { found: yes|no }: the person's check on a verdict
// The monthly report (lib/monthly-report.js, Signal → Report, 10 Dec 2026): GET /api/v1/report ?month=YYYY-MM (this month by
//                                         default) ?format=text: goals, what went out, press and outreach, strategies, money, decisions
// Strategies (lib/strategies.js, Core → Test file → Strategies, 10 Dec 2026): the ways to reach the goals, a part of the Goals stage.
//   GET  /api/v1/strategies               the criteria, the latest proposal (PESO mix, ideas with scores), the team's ideas, decided before
//   POST /api/v1/strategies/propose       { ask?, material?, confirm }: Vetto proposes 3 to 5 ideas, one Claude call, on the person's yes
//   POST /api/v1/strategies/ideas         { kind, title, serves?, why?, headline?, key_messages?, format?, measure? }: the team's own idea
//   POST /api/v1/strategies/ideas/:id/decide  { verdict: picked|vetoed, reason, account?, words? }: a pick opens an outreach
//                                         list (PR) or a batch (activation); both go to the decision and taste logs
//   GET  /api/v1/experiments              the brand's goals with progress, then every experiment: arms, rounds, A/B call, weeks, paid totals and organic apart
//   POST /api/v1/experiments              a new one;  POST /api/v1/experiments/:id  its settings
//   POST /api/v1/experiments/:id/arms     a new arm (with its link code);  POST /api/v1/arms/:id/stop
//   POST /api/v1/days                     one arm (id or link code), one day: spend, impressions, clicks, outcomes, revenue
// The test file (lib/stages.js, 26 Nov 2026): the eight stages from research to content, worked in Claude, kept here.
//   GET  /api/v1/goals                    the brand's running goals, short;  GET /api/v1/goals/:id (or main)  one goal's
//                                         transparency view: baseline, target, last day, the latest number and where it came
//                                         from, its pieces with state, cost, post and numbers, money against the caps, the
//                                         decisions with the person's words, the next step (lib/goal-view.js)
//   GET  /api/v1/goal/number?day=         the goal's number of a day (the brand's today by default), who typed it, source "hand"
//   POST /api/v1/goal/number              { value, day?, note? }: typed by hand, in the same store as the goal's page, POST /downloads (a daily goal's count
//                                         of the day, or the total so far of a goal of the brand's own; lib/downloads.js)
//   GET  /api/v1/stages                   every stage's state and what it lacks, the first stage not done (next), the content
//                                         money, the spend, the goals, and the brand's one next step (next_step, lib/next.js)
//   GET  /api/v1/stages/:stage/method     Vetto's method: what to ask, the rules, the shape, what it builds on, the notes
//   GET  /api/v1/stages/:stage            the latest version, the approved one, the history
//   POST /api/v1/stages/:stage            a new version { summary, body, sources, notes, cost_usd }: proposed
//   POST /api/v1/stages/:stage/decide     { verdict: approved|vetoed, reason, version?, words? }: the team's word; words:
//                                         the person's own words, quoted, kept with where they were said (chat or api)
//   POST /api/v1/stages/:stage/recommend  { ask?, material?, confirm? }: Vetto writes the stage itself (a Claude call, under
//                                         the cap): confirm: true on the person's yes, or inside the brand's standing yes;
//                                         otherwise { needs_yes, estimate_usd } and nothing is paid
//   GET  /api/v1/insights                 what Vetto sees in its own data, worst first (?about=experiments|stages|…); free
//   GET  /api/v1/spend                    this month against the cap, what the chat paid for
//   POST /api/v1/spend/check              { usd, kind? } or { task, model?, count?, seconds?, characters?, input? }: does the cap (generation, or kind 'ads') allow a paid call? With a task the router prices it (estimate)
//   GET  /api/v1/route?task=&count=&seconds=&characters=&input=   which model a task takes, its price, why, and the other choices (lib/router.js; free)
//   GET  /api/v1/bakeoffs?kind=           this brand's bake-offs, newest first (free)
//   POST /api/v1/bakeoffs/estimate        { kind, candidates: [model], inputTokens?, outputTokens?, count?, seconds?, input? }: what
//                                         running them costs, each priced as the router prices it, shown before any call (free)
//   POST /api/v1/bakeoffs                 { kind, input, candidates: [{ model, output, usd }], judged_by? }: a bake-off that was run
//   POST /api/v1/bakeoffs/:id/decide      { winner, words }: the person's pick, only in their own words; from then on the router
//                                         gives that kind the winner at this brand (source bakeoff)
//   POST /api/v1/costs                    { what, provider, usd, stage?, model?, task? }
//   POST /api/v1/scan                     { link, name?, handles?, paid? }: the brand scan (paid: the owner only, after a yes)
//   GET  /api/v1/scan                     the latest scan, what it found;  GET /api/v1/scan/:id  one, small: its content in pages (?platform &limit &cursor &fields &item, ?full=1 for everything)
//   POST /api/v1/scan/:id/mark            { kind: channel|item|founder, key, mark: yes|veto|'' };  POST /api/v1/scan/:id/update
// Design MCP (lib/design-questions.js, 7 Dec 2026): the tap-only questions an agent asks about a web page, free.
//   GET  /api/v1/design/questions         the questions: each with its why and options to tap, a text always optional; the brand
//                                         questions the brand already answered are left out
// Steps 3-5 (lib/design-engine.js): the design decisions. Every run belongs to the key's brand; 20 reviews a key a day.
//   POST /api/v1/design/review            { page }: the page input (lib/design-input.js) -> { review_id, summary, findings }
//   POST /api/v1/design/plan              { review_id, request?, look?: keep|bold } -> { plan_id, changes, keep, look, tokens }
//   POST /api/v1/design/check             { review_id, html, plan_id? } -> { pass, issues, critic, rendered }
// Lens, read-only (lib/lens-api.js, 2 Dec 2026): what the brand's audience already sees, in short answers with their evidence.
//   GET  /api/v1/lens                     what Lens has and the save in focus
//   GET  /api/v1/lens/trends              the radar's TikTok videos, best score first (?limit)
//   GET  /api/v1/lens/saves               the saves, newest first (?limit, ?kind=save|study|all);  GET /api/v1/lens/saves/:id  one, read
//   GET  /api/v1/lens/patterns            the saves grouped by one label (?by=hook_type…, ?source=save|study|all)
//   GET  /api/v1/lens/tensions            the latest tensions with the saves they rest on
//   GET  /api/v1/lens/accounts            the accounts the saves come from;  GET /api/v1/lens/accounts/:key  one, with its profile
//   GET  /api/v1/lens/ads                 the winning-ads library, strongest first (?q, ?channel, ?format, ?limit)
// The radar widened (3 Dec 2026): suggestions built from Vetto's own data, the person's yes, a scan on demand.
//   GET  /api/v1/lens/suggest             watch terms and accounts to propose, each with its source and check; free
//   POST /api/v1/lens/watch               { add_terms, remove_terms, add_accounts, remove_accounts }: the kit's watch lists
//   POST /api/v1/lens/scan                { terms?, accounts?, confirm? }: the plan and its cost; confirm: true runs it (owner)
// Pieces and their states (lib/pieces.js, phase 4 part A, 8 Dec 2026): a piece is a unit of a batch on Studio → Batches.
//   GET  /api/v1/batches                  the brand's batches (?goal, ?limit): name, level, account, goal, how many pieces
//   POST /api/v1/batches/:id              { goal }: the batch moves to that goal; its pieces count for it from now on
//   GET  /api/v1/pieces                   the brand's pieces (?batch, ?state, ?made_in, ?goal, ?limit), each with its state,
//                                         cost and goal (its batch's: a batch belongs to one goal, the main one by default)
//   GET  /api/v1/pieces/:id               one piece, with every change of state (who, when, the words) and its costs
//   POST /api/v1/pieces                   { kind, made_in, made_with?, batch? | subject + account? + goal?, script?, reference?,
//                                         files?, state?, words? }: a new piece in a batch (a new batch when none is named;
//                                         with no account it is the brand's own until a piece is posted)
//   POST /api/v1/pieces/:id/state         { state, words?, reason?, said_by?, post?, account? }: only a person approves (8 Dec
//                                         2026): approved with said_by "person" is the person's yes, their words quoted and
//                                         passed on; without it the agent only proposes (proposed: true, the piece stays
//                                         where it is, the proposal shown until a person decides); a
//                                         step back keeps the reason; posted asks for the account when the batch has none
//                                         (409 when the brand has none); post (the post's link) puts it in Numbers
//   POST /api/v1/pieces/:id/files         { files: [{ url, name?, role?, made_in?, made_with? }] }: links to its files (a Mac path is fine)
//   GET  /api/v1/figma/reader?node=5:146  the Plugin API code that reads a frame for the check (use_figma or the plugin)
//   POST /api/v1/pieces/:id/check         { spec }: a Figma frame as lib/figma-read-piece.txt reads it -> pass / warn / fail per check
//                                         (lib/figma-check.js, brand-design Gate 7); free, writes nothing
//   POST /api/v1/pieces/:id/costs         { usd, what, provider?, model?, task? }: what was paid for it, counted under the brand's cap
// Figma jobs (lib/figma-jobs.js, route A of research/start-chat/PLAN.md §2.4, 14 Dec 2026): the platform asks, the person's
// own Claude builds the piece in Figma through the official Figma MCP (use_figma), and links the frames back.
//   GET  /api/v1/figma/jobs               the open jobs first, then the latest done (?state, ?limit)
//   POST /api/v1/figma/jobs               { piece, file?, page?, note?, flow?, node? }: a job for a static or a carousel whose
//                                         brief is approved (409 when it is not); one open job a piece
//   GET  /api/v1/figma/jobs/:id           the job: brief, look, layout, kit, pictures, and the code to run with use_figma
//   POST /api/v1/figma/jobs/:id/take      { file? }: Claude takes it before building (the Figma file, when the job had none)
//   POST /api/v1/figma/jobs/:id/done      { frames: [{ url } | { node, name? }], file_key?, note? }: the frames, linked to the
//                                         piece (made_in claude, made_with figma-mcp); never an approval
//   POST /api/v1/figma/jobs/:id/drop      { reason }: nobody will build it
//   POST /api/v1/pieces/:id/post          { platform, account, url | post_id, posted_at?, job_id?, source? }: a post of the
//                                         piece (phase 4 part C): from social-mcp after it posted, or by hand on any channel;
//                                         moves it to posted, puts a TikTok/Instagram post into Numbers and, on a connected
//                                         TikTok account, has its numbers pulled; a job recorded twice is kept once
// Measurement per piece (lib/post-checkpoints.js, phase 5 part 4, 8 Dec 2026): every post gets 24 h, 48 h and 7 days
// checkpoints; where Vetto cannot fetch the numbers (a post made by hand, Instagram, a test account) the checkpoint asks.
//   GET  /api/v1/pieces/:id/measure       the piece's posts, each with its three checkpoints (state, due time, numbers, source)
//   GET  /api/v1/checkpoints              the checkpoints that ask for numbers now (due), and those waiting for the TikTok pull
//   POST /api/v1/checkpoints              { post | piece, mark: 24h|48h|7d, views?, likes?, comments?, shares?, saves? }: numbers
//                                         entered by hand at a due checkpoint (source "hand"; again replaces them)
// A new brand without the pages (lib/api-keys.js, 30 Nov 2026): the key's person owns it.
// The step log (lib/steps.js, 4 Dec 2026): what was done in the brand, from the app and through this API.
//   GET  /api/v1/steps                    the work, newest first: one Claude conversation's calls together (?limit, ?conversation, ?source)
// The decision log (lib/decisions.js, phase 5 part 3, 8 Dec 2026): every yes and veto a person gave, in one place.
//   GET  /api/v1/decisions                newest first (?about=stage,piece,spend,way,goal,proposal,finding,warning, ?since,
//                                         ?until, ?verdict=yes,no,edit,skip, ?subject_type, ?subject_id, ?limit): who, what
//                                         it was about, their words, the reason, where it was said, when, the request id
//   GET  /api/v1/questions                the onboarding questions, their options and what may be written
//   POST /api/v1/questions/proposal       { answers }: the goal, caps and ways of working Vetto proposes, each with why (free)
//   POST /api/v1/decisions/confirm        { about: goal|caps|way, words, said_by? }: a yes, in the person's words, to the brand's current
//                                         goal, caps or way, in the decision log; no value changes
//   POST /api/v1/brands                   { name, answers, website?, accounts?, goal?, caps?, way?, words? }: the brand, its
//                                         onboarding, its own key; the kit filled where empty, the confirmed goal, caps and
//                                         way, each a decision with the person's words (words: required with any of them)
// The talk before a plan (lib/talk.js, 8 Dec 2026): Vetto reads a request, looks in what it knows, asks only what is
// missing, then recommends 1 or 2 ways of working; a plan is drawn only after the person picks one.
//   POST /api/v1/talks                    { text, talk?, said_by? }: one turn (a new talk without talk). Vetto thinks with
//                                         Claude under the brand's content cap, as on the page (9 Dec 2026): a cost line and
//                                         a spend record each turn, no stop; plain words only without Claude, saying why
//   GET  /api/v1/talks/:id                the talk: what was said, Vetto's last turn, its ways
//   POST /api/v1/talks/:id/pick           { way, words?, said_by? }: the person's pick: the plan is drawn (a flow on Start), its link back
// A plan once drawn (lib/flows.js, Start 8, PLAN.md §4): seen, changed, run and answered from the chat, as on Start.
//   GET  /api/v1/flows/:id                the plan: its steps in the order they run, each with its state, params, what it
//                                         says and waits for; its cost against the cap; the steps it may add
//   POST /api/v1/flows/:id/edit           { add?: [{ kind, after?, params? }], remove?: [step ids], params?: { step: {…} },
//                                         count? }: the same rules as the canvas (checkPlan): a stop the plan keeps is refused
//   POST /api/v1/flows/:id/change         { text, confirm?, base? }: a change in words; without confirm a before/after with the
//                                         new cost (nothing changes); with confirm: true (the person's yes) and base it is applied
//   POST /api/v1/flows/:id/start          runs the plan up to its first stop (a pick, a yes to a cost)
//   POST /api/v1/flows/:id/answer         { node, pick? | own? | yes?, model?, words, said_by? }: the person's answer at a stop,
//                                         with their own words (words: required); a yes to a cost is theirs only
// What a person sends in the talk (lib/attachments.js, research/start-chat/PLAN.md §1 and §4): pictures (9 Dec 2026),
// PDFs and Office files (10 Dec 2026).
//   POST /api/v1/attachments              multipart: file (one or more: PNG/JPG/WebP/HEIC 10 MB, PDF 32 MB, docx/pptx/xlsx
//                                         20 MB), talk?, note?, pages? ("1-20", for a document over 30 pages); or JSON
//                                         { url, talk?, note? }: a site (read once, free; never a local or private
//                                         address) or a TikTok/Instagram post (its Radar save, source talk): kept in
//                                         the talk as A1, A2… (a new talk with nothing said yet when talk is not given); read in
//                                         the next turn, POST /api/v1/talks { talk, text, attachments?: ["A1"] }, under the cap
//   GET  /api/v1/talks/:id/attachments    what was sent in a talk, each with its exact state and what was read from it
//   POST /api/v1/talks/:id/attachments/:ref/remove  the person who sent it takes it out (the file goes, its number stays)
//   POST /api/v1/talks/:id/attachments/:ref/read    { words }: the person's yes to reading a post's Radar save (a paid
//                                         analysis, its estimate said first); saving a post link spends nothing
//   POST /api/v1/talks/:id/attachments/:ref/keep    { facts: [1, 3] | "all", as: fact | reference | look }: what the person
//                                         ticks of what was read: facts go to the almanac with their source; a look is a
//                                         proposed version of the look stage (it counts after their yes)
// Pictures and video made by the platform (lib/media-gen.js, 10 Dec 2026): Vetto pays with its own Cloudflare key, so no one
// keeps a provider key on their machine. A writer starts one only with the person's yes, under the brand's and the key's caps.
//   POST /api/v1/generate                 { kind: image|video, prompt, model?, count?, ratio?, seconds?, refs?, first?, last?,
//                                         character?, piece? }: without confirm the estimate and the caps after it (free);
//                                         with confirm: true and words (the person's yes, quoted) the job starts, in the background
//   GET  /api/v1/generate                 the brand's latest jobs;  GET /api/v1/generate/:id  one, with its files and errors
//   GET  /api/v1/generate/:id/files/:n    the file itself (the key's brand only)
//   POST /api/v1/generate/:id/piece       { piece }: a finished job made without a piece, given to it: its cost moves to the piece
//                                         (counted once), its files become the piece's
// The MCP server and its skill, for anyone to download (no key: they are code and words, nothing of a brand's):
//   GET  /api/v1/mcp/server.mjs, GET /api/v1/mcp/SKILL.md, GET /api/v1/mcp/install.sh (the one install line)
// Sign-up from the chat, before any key (3 Dec 2026, system/LENS-MCP.md): any email, an emailed code, then a key per brand.
//   POST /api/v1/signup/code              { email }: a 6-digit code by email (10 minutes)
//   POST /api/v1/signup/verify            { email, code, name?, brand?: { name, website?, accounts? } }: the account and its keys
// Limits: 600 calls a minute from one address before the key is checked, 120 a minute per key. A key may have its own
// monthly cap (memberships.api_cap_usd, lib/api-keys.js) on top of the brand's: a paid call past it answers 402.
// Viewers read; owners and editors write. Nothing here posts or starts an ad; money is spent only by the paid scan and
// a confirmed Lens scan, and only on the word of the owner or an approver the owner named.
// Cloudflare Access must let /api/v1/* through (system/CLOUDFLARE.md, the public paths): the key is the lock.
import { Router } from 'express';
import { one, today } from '../lib/db.js';
import { B, withBrand } from '../lib/brand-context.js';
import { brandCtx } from '../lib/brand-kit-store.js';
import { limit } from '../lib/ratelimit.js';
import * as links from '../lib/links.js';
import * as outreach from '../lib/outreach.js';
import * as coverage from '../lib/coverage.js';
import * as strategies from '../lib/strategies.js';
import * as monthlyReport from '../lib/monthly-report.js';
import * as coverageScore from '../lib/coverage-score.js';
import * as ex from '../lib/experiments.js';
import * as stages from '../lib/stages.js';
import * as almanac from '../lib/almanac.js';
import * as removed from '../lib/removed.js';
import * as scans from '../lib/brand-scan.js';
import * as insights from '../lib/insights.js';
import * as lens from '../lib/lens-api.js';
import * as design from '../lib/design-engine.js';
import { brandSetting, answers as cleanAnswers, SHOWN_MAX } from '../lib/onboarding.js';
import * as intake from '../lib/intake.js';
import { shortUrl } from './links.js';
import * as keys from '../lib/api-keys.js';
import * as goals from '../lib/goals.js';
import * as figmaJobs from '../lib/figma-jobs.js';
import * as goalView from '../lib/goal-view.js';
import * as downloads from '../lib/downloads.js';
import { brandNext } from '../lib/next.js';
import * as steps from '../lib/steps.js';
import * as decisions from '../lib/decisions.js';
import { issueSignupCode, checkSignupCode, okEmail, normEmail, WRONG_CODE } from '../lib/auth.js';
import { send as sendMail, mailConfigured, codeEmail } from '../lib/mail.js';
import { config } from '../lib/config.js';
import { appUrl } from '../lib/app-links.js';
import { brandById } from '../lib/brand-request.js';
import fs from 'node:fs';
import path from 'node:path';
import * as standing from '../lib/standing.js';
import * as spend from '../lib/spend.js';
import * as pieces from '../lib/pieces.js';
import * as pieceRecord from '../lib/piece-record.js';
import * as brandPage from '../lib/brandpage.js';
import * as handoff from '../lib/stage-handoff.js';
import * as briefs from '../lib/briefs.js';
import * as figmaCheck from '../lib/figma-check.js';
import { fontsOf } from '../lib/brandbook.js';
import * as references from '../lib/references.js';
import * as tastePlay from '../lib/taste-play.js';
import * as postCheckpoints from '../lib/post-checkpoints.js';
import * as talk from '../lib/talk.js';
import * as flows from '../lib/flows.js';
import * as router from '../lib/router.js';
import * as bakeoffs from '../lib/bakeoffs.js';
import * as att from '../lib/attachments.js';
import * as mediaGen from '../lib/media-gen.js';
import multer from 'multer';

export const apiRouter = Router();

const keyOf = req => /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1]?.trim() || null;
// The member a key names, in the brand the request runs for (lib/brand-request.js keyBrand chose it from the same key).
export function keyMember(req) {
  const t = keyOf(req);
  if (!t) return null;
  return one(`SELECT m.id AS membership_id, m.user_id, m.role, m.approver, u.name FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.api_token = ? AND m.brand_id = ? AND m.removed_at IS NULL AND u.disabled_at IS NULL`, t, B()) || null;
}
const WRITERS = new Set(['owner', 'editor']);
// Money is approved by the brand's owner or an approver the owner named (lib/brand-request.js approves).
const approverKey = m => m.role === 'owner' || (m.role === 'editor' && Boolean(m.approver));

// The MCP server and its skill (tools/vetto-mcp), before the key: an outside developer downloads them from here, since
// the repository is private. In the image they are at /app/tools/vetto-mcp (Dockerfile).
const MCP_DIR = path.resolve(import.meta.dirname, '..', '..', 'tools', 'vetto-mcp');
const MCP_FILES = { 'server.mjs': ['server.mjs', 'text/javascript; charset=utf-8'], 'SKILL.md': ['skill/SKILL.md', 'text/markdown; charset=utf-8'],
  'lens-SKILL.md': ['skill/lens/SKILL.md', 'text/markdown; charset=utf-8'],
  'design-SKILL.md': ['skill/design/SKILL.md', 'text/markdown; charset=utf-8'],
  'install.sh': ['install.sh', 'text/x-shellscript; charset=utf-8'] };
apiRouter.get('/api/v1/mcp/:file', (req, res, next) => {
  const f = MCP_FILES[req.params.file];
  if (!f) return next();
  const file = path.join(MCP_DIR, f[0]);
  if (!fs.existsSync(file)) return res.status(404).json({ ok: false, error: 'The MCP files are not in this build.' });
  // the install line sets up the Vetto it was downloaded from (staging or production)
  const text = fs.readFileSync(file, 'utf8').replaceAll('__VETTO_URL__', config.baseUrl);
  res.type(f[1]).set('Cache-Control', 'no-cache').send(text);
});

// ---------------------------------------------------------------- sign-up from the chat, before any key
// The same fences as the sign-in page's codes (routes/core.js): 3 codes per email in 15 minutes, 10 per address an hour,
// 30 tries per address in 15 minutes; a code lives 10 minutes and dies on the fifth wrong try (lib/auth.js).
const signupEmail = req => normEmail(req.body?.email);
apiRouter.post('/api/v1/signup/code',
  limit({ name: 'signup-email', max: 3, windowMs: 15 * 60 * 1000, key: signupEmail, message: 'Three codes in 15 minutes is the most for one email. Try again later.' }),
  limit({ name: 'signup-ip', max: 10, windowMs: 60 * 60 * 1000, message: 'Too many codes from this network. Try again in an hour.' }),
  async (req, res) => {
    const email = signupEmail(req);
    if (!okEmail(email)) return res.status(400).json({ ok: false, error: 'email: that does not look like an email address.' });
    const code = issueSignupCode(email, { ip: req.ip });
    if (mailConfigured()) {
      const r = await sendMail({ to: email, ...codeEmail(code) });
      if (!r.sent) { console.error(`[signup] the code email did not go out: ${r.reason}`); return res.status(502).json({ ok: false, error: 'The email did not go out. Try again in a minute.' }); }
    } else console.log(`[signup] no EMAIL_API_KEY: the code for ${email} is ${code}`);
    res.set('Cache-Control', 'no-store').json({ ok: true, sent_to: email, expires_minutes: 10, next: 'Ask the person for the 6-digit code in the email, then verify it.' });
  });
apiRouter.post('/api/v1/signup/verify',
  limit({ name: 'signup-check', max: 30, windowMs: 15 * 60 * 1000, message: 'Too many tries from this network. Try again in 15 minutes.' }),
  (req, res) => {
    const email = signupEmail(req);
    const b = req.body?.brand;
    const brand = b && typeof b === 'object' && !Array.isArray(b) ? b : null;
    if (!checkSignupCode(email, req.body?.code)) return res.status(400).json({ ok: false, error: WRONG_CODE });
    let r;
    try { r = keys.signUp(email, { name: req.body?.name, brand }); } catch (e) { return res.status(e.status || 400).json({ ok: false, error: e.message }); }
    if (!r) return res.status(400).json({ ok: false, error: WRONG_CODE });   // a disabled account: the same words as a wrong code
    res.set('Cache-Control', 'no-store').json({ ok: true, you: r.user, brands: r.brands });
  });

// Two fences (lib/ratelimit.js, by req.ip: the visitor's address, which the Worker sets from CF-Connecting-IP and the
// engine trusts one hop for, ENGINE_TRUST_PROXY=1): many calls from one address before the key is known stop guessing;
// each key has its own 120 a minute, so a team behind one address does not share one.
apiRouter.use('/api/v1', limit({ name: 'api-v1-ip', max: 600, windowMs: 60 * 1000, message: 'Too many calls from this address: at most 600 a minute.' }), (req, res, next) => {
  let m = null;
  try { m = keyMember(req); } catch { m = null; }  // no brand for the key: lib/brand-request.js let it through without one
  if (!m) return res.status(401).json({ ok: false, error: 'No valid key. Make one on Signal → Experiments, then send it as Authorization: Bearer <key>.' });
  if (req.method !== 'GET' && !WRITERS.has(m.role)) return res.status(403).json({ ok: false, error: `A ${m.role} reads only; an owner or an editor writes.` });
  req.member = m;
  res.set('Cache-Control', 'no-store');
  next();
}, limit({ name: 'api-v1-key', max: 120, windowMs: 60 * 1000, key: req => req.member.membership_id, message: 'Too many calls: at most 120 a minute for one key.' }));

// An answer about something the web app shows carries app_url, its full link (lib/app-links.js); one with no page has none.
const ok = (res, body) => {
  let link = null;
  try { link = body.app_url === undefined ? appUrl(res.req.path, brandById(B())?.slug) : null; } catch { link = null; }
  res.json({ ok: true, ...body, ...(link ? { app_url: link } : {}) });
};
const wrap = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) { res.status(e.name === 'SpendCapError' || e.name === 'KeyCapError' ? 402 : e.status || 400).json({ ok: false, error: e.message, ...(e.errors ? { errors: e.errors } : {}) }); }
};

// ---------------------------------------------------------------- what the numbers look like outside
const linkOut = l => ({ id: l.id, code: l.code, url: shortUrl(l.code), label: l.label, kind: l.kind, sends_to: links.targetOf(l),
  taps_7_days: l.clicks7 ?? undefined, taps: l.clicks ?? undefined, last_tap: l.lastClick ?? undefined });
const totalsOut = t => ({ spend: t.spend, impressions: t.impressions, clicks: t.clicks, clicks_per_dollar: t.clicksPerUsd, outcomes: t.outcomes,
  revenue: t.revenue, roas: t.roas, cost_per_outcome: t.costPerOutcome });
const armOut = a => ({ id: a.id, round: a.round, label: a.label, kind: a.kind, code: a.code, url: a.code ? shortUrl(a.code) : null,
  stopped: Boolean(a.stopped_at), totals: totalsOut(a.t),
  days: a.days.map(d => ({ day: d.day, spend: d.spend, impressions: d.impressions, clicks: d.clicks, clicks_from: d.clicksFrom, outcomes: d.outcomes, revenue: d.revenue })) });
export const reportOut = r => ({
  id: r.experiment.id, name: r.experiment.name, question: r.experiment.question, outcome: r.experiment.outcome,
  value_each: r.experiment.value_each, status: r.experiment.status,
  totals: totalsOut(r.total), organic_totals: totalsOut(r.organic), this_week: totalsOut(r.thisWeek), last_week: totalsOut(r.lastWeek),
  weeks: r.weeks.map(w => ({ week_of: w.week, ...totalsOut(w.t) })),
  rounds: r.rounds.map(x => ({ round: x.round, call: { verdict: x.call.verdict, winner_arm: x.call.winner ?? null, keep_arm: x.call.keep ?? null, ratio: x.call.ratio ?? null, why: x.call.why },
    arms: x.arms.map(armOut) })),
});

// ---------------------------------------------------------------- the calls
apiRouter.get('/api/v1/brand', (req, res) => {
  const ctx = brandCtx();
  ok(res, { brand: { id: B(), slug: req.brand?.slug, name: req.brand?.name, currency: ctx.market?.currency || 'USD', today: today() },
    you: { name: req.member.name, role: req.member.role, approves_money: approverKey(req.member), key_cap: keys.keyCap(req.member.membership_id) },
    tracked_links: Boolean(ctx.capabilities?.tracked_links), default_link_target: ctx.links?.target || null,
    ab_rule: { min_impressions_per_arm: ex.RULE.minImpressions, clicks_per_dollar_ratio: ex.RULE.ratio },
    onboarding: onboardingOut() });
});
// What the owner said in the onboarding (lib/onboarding.js): the answers, "What we understood", "What we found".
const parsed = (key, d) => { try { return JSON.parse(brandSetting(B(), key) ?? 'null') ?? d; } catch { return d; } };
const onboardingOut = () => ({ answers: parsed('answers', {}), understood: parsed('understood', []), found: parsed('found', null), website: brandSetting(B(), 'link') || null });

apiRouter.get('/api/v1/links', (req, res) => ok(res, { links: links.list().map(linkOut) }));
apiRouter.post('/api/v1/links', wrap((req, res) => {
  const l = links.add(req.body || {}, req.member.user_id);
  ok(res, { link: linkOut(l) });
}));

// Outreach (lib/outreach.js): the lists of the people a push writes to, with the key messages coverage is checked against.
apiRouter.get('/api/v1/outreach', (req, res) => ok(res, { lists: outreach.lists({ archived: ['1', 'true'].includes(String(req.query.archived)) }), states: outreach.STATES }));
apiRouter.get('/api/v1/outreach/:id', (req, res) => {
  const l = outreach.get(req.params.id);
  if (!l) return res.status(404).json({ ok: false, error: 'That outreach list is not in Vetto.' });
  ok(res, { list: l });
});
apiRouter.post('/api/v1/outreach', wrap((req, res) => ok(res, { list: outreach.create(req.body || {}, req.member.user_id) })));
apiRouter.post('/api/v1/outreach/people/:id', wrap((req, res) => ok(res, { person: outreach.setState(req.params.id, req.body || {}) })));
apiRouter.post('/api/v1/outreach/:id/people', wrap((req, res) => {
  const b = req.body || {};
  const added = (Array.isArray(b.people) ? b.people : [b]).map(p => outreach.addPerson(req.params.id, p, req.member.user_id));
  ok(res, { added, list: outreach.get(req.params.id) });
}));
apiRouter.post('/api/v1/outreach/:id', wrap((req, res) => ok(res, { list: outreach.update(req.params.id, req.body || {}) })));
// The monthly report (lib/monthly-report.js): one month of the brand, read-only; ?format=text gives the plain-text version.
apiRouter.get('/api/v1/report', wrap(async (req, res) => {
  const r = await monthlyReport.report({ month: req.query.month });
  if (String(req.query.format) === 'text') return res.type('text/plain; charset=utf-8').send(monthlyReport.text(r));
  ok(res, { report: r, text: monthlyReport.text(r) });
}));
// Strategies (lib/strategies.js): Vetto's ideas for the goals, the team's own, picks and vetoes.
apiRouter.get('/api/v1/strategies', (req, res) => ok(res, { ...strategies.overview(), method: strategies.method() }));
apiRouter.post('/api/v1/strategies/propose', wrap(async (req, res) => {
  const b = req.body || {};
  keys.guard(req.member.membership_id, strategies.PROPOSE_USD);
  if (b.confirm !== true) return ok(res, { needs_yes: true, estimate_usd: strategies.PROPOSE_USD, spend_check: stages.canSpend(strategies.PROPOSE_USD),
    says: `Vetto's strategy ideas are one Claude call, about $${strategies.PROPOSE_USD.toFixed(2)}, counted under the brand's cap. Ask the person; on their yes, call again with confirm: true.` });
  decisions.record({ about: 'spend', kind: 'strategy_propose', subject: { type: 'strategy_proposal', id: 'next' }, verdict: 'yes',
    what: `Vetto's strategy ideas, about $${strategies.PROPOSE_USD.toFixed(2)}`, words: b.words || null, userId: req.member.user_id });
  ok(res, await strategies.propose({ ask: b.ask, material: b.material }, req.member.user_id));
}));
apiRouter.post('/api/v1/strategies/ideas', wrap((req, res) => ok(res, { idea: strategies.addOwn(req.body || {}, req.member.user_id) })));
apiRouter.post('/api/v1/strategies/ideas/:id/decide', wrap((req, res) => {
  const b = req.body || {};
  ok(res, strategies.decide(req.params.id, { verdict: b.verdict, reason: b.reason, account: b.account ?? null, words: b.words ?? null, said_in: b.said_in ?? null }, req.member.user_id));
}));
// Coverage (lib/coverage.js): what the press wrote, the person's checks, the share of voice.
apiRouter.get('/api/v1/coverage', (req, res) => ok(res, { ...coverage.list({ show: String(req.query.show || 'all'), limit: req.query.limit }), pull_through: coverageScore.pullThrough() }));
apiRouter.post('/api/v1/coverage', wrap((req, res) => ok(res, { item: coverage.add(req.body || {}, req.member.user_id) })));
apiRouter.post('/api/v1/coverage/settings', wrap((req, res) => ok(res, { settings: coverage.saveSettings(req.body || {}) })));
apiRouter.post('/api/v1/coverage/collect', wrap(async (req, res) => ok(res, { collected: await coverage.collect(), ...coverage.list({ limit: 50 }) })));
apiRouter.post('/api/v1/coverage/items/:id', wrap((req, res) => ok(res, { item: coverage.check(req.params.id, req.body || {}) })));
// with the cap check on the estimate (the same as vetto_spend_check), so the chat shows both before it asks for the yes
apiRouter.get('/api/v1/coverage/score', (req, res) => {
  const sc = coverageScore.summary();
  ok(res, { ...sc, ...(sc.estimate?.pairs ? { spend_check: stages.canSpend(sc.estimate.usd) } : {}) });
});
apiRouter.post('/api/v1/coverage/score', wrap((req, res) => {
  const est = coverageScore.estimate();
  if (est.pairs) keys.guard(req.member.membership_id, est.usd);   // the key's own cap, as for the other paid calls
  ok(res, { run: coverageScore.start({ confirm: req.body?.confirm, userId: req.member.user_id }) });
}));
apiRouter.post('/api/v1/coverage/scores/:id', wrap((req, res) => ok(res, { score: coverageScore.check(req.params.id, req.body || {}, req.member.user_id) })));

// The brand's goals lead (lib/goals.js): the main one against its baseline and target, then every experiment's paid numbers.
apiRouter.get('/api/v1/experiments', (req, res) => ok(res, { goals: goals.withProgress(), experiments: ex.reports().map(reportOut) }));
apiRouter.post('/api/v1/experiments', wrap((req, res) => {
  const e = ex.create(req.body || {}, req.member.user_id);
  ok(res, { experiment: reportOut(ex.report(e.id)) });
}));
apiRouter.post('/api/v1/experiments/:id/arms', wrap((req, res) => {
  const a = ex.addArm(req.params.id, req.body || {}, req.member.user_id);
  ok(res, { arm: { id: a.id, round: a.round, label: a.label, kind: a.kind, code: a.code, url: a.code ? shortUrl(a.code) : null, ad: a.ad_key ?? null } });
}));
apiRouter.post('/api/v1/experiments/:id', wrap((req, res) => {
  const e = ex.update(req.params.id, req.body || {});
  if (!e) return res.status(404).json({ ok: false, error: 'That experiment is not in Vetto.' });
  ok(res, { experiment: reportOut(ex.report(e.id)) });
}));
apiRouter.post('/api/v1/arms/:id/stop', wrap((req, res) => {
  const a = ex.arm(req.params.id);
  if (!a) return res.status(404).json({ ok: false, error: 'That arm is not in Vetto.' });
  ok(res, { stopped: ex.stopArm(a.id) });
}));
// One arm, one day. The arm by its id, or by its link code (the ct in the ad). A field left out keeps what was there.
apiRouter.post('/api/v1/days', wrap((req, res) => {
  const b = req.body || {};
  const a = b.arm ? ex.arm(b.arm) : b.code ? ex.armByCode(b.code) : null;
  if (!a) return res.status(404).json({ ok: false, error: 'Name the arm: arm (its id) or code (its link code).' });
  const pick = Object.fromEntries(['day', 'spend', 'impressions', 'clicks', 'outcomes', 'revenue'].filter(k => k in b).map(k => [k, b[k]]));
  const d = ex.saveDay(a.id, pick, { userId: req.member.user_id, source: 'api' });
  ok(res, { saved: d, experiment: reportOut(ex.report(a.experiment_id)), vetto_says: says('experiments') });
}));

// The transparency view of a goal (lib/goal-view.js, phase 5): the same answer as the page Core → Test file → the goal.
apiRouter.get('/api/v1/goals', (req, res) => ok(res, { goals: goalView.list() }));
apiRouter.get('/api/v1/goals/:id', wrap(async (req, res) => {
  const v = await goalView.view(req.params.id);
  if (!v) return res.status(404).json({ ok: false, error: `No goal ${String(req.params.id).slice(0, 20)} in this brand. List them with GET /api/v1/goals, or ask for "main".` });
  ok(res, v);
}));

// The goal's number of a day, by hand (lib/downloads.js): the same store as Signal. day defaults to the brand's today.
apiRouter.get('/api/v1/goal/number', wrap((req, res) => ok(res, downloads.goalNumber({ day: req.query.day }))));
apiRouter.post('/api/v1/goal/number', wrap((req, res) => ok(res, downloads.typeGoalNumber(req.body?.value, req.member.user_id, { day: req.body?.day, note: req.body?.note }))));

// ---------------------------------------------------------------- the test file (lib/stages.js)
// next_step is the brand's one next step (lib/next.js brandNext): the same rule, and the same step, as the platform's pages.
// A confirmed goal decides the Goals stage, as the test file page and the next rule read it: its stage, still "proposed" or
// empty, shows as approved here too, and the first stage not done moves on (the page and the API show the same).
function stagesView() {
  const o = stages.overview();
  const confirmed = Boolean(goals.main() || goals.list().find(g => g.status === 'approved'));
  if (!confirmed) return o;
  const list = o.stages.map(s => (s.stage === 'goals' && s.status !== 'skipped' && s.status !== 'approved' ? { ...s, status: 'approved', decided_by: 'the confirmed goal' } : s));
  const next = list.find(s => s.status !== 'approved' && s.status !== 'skipped') || null;
  return { ...o, stages: list, next: next ? { stage: next.stage, label: next.label, status: next.status } : null };
}
// One next (VETTO.md, phase 5): next_step is THE next. The first stage not approved is said as what it is, first_open_stage,
// so an agent never reads two "next" in one answer (round 1 of the phase 6 test set, case C59).
apiRouter.get('/api/v1/stages', wrap(async (req, res) => {
  const { next, ...v } = stagesView();
  ok(res, { ...v, first_open_stage: next, goals: goals.withProgress(), next_step: await brandNext() });
}));
apiRouter.get('/api/v1/stages/:stage/method', wrap((req, res) => ok(res, { method: stages.method(req.params.stage) })));
apiRouter.get('/api/v1/stages/:stage', wrap((req, res) => {
  const latest = stages.latest(req.params.stage);
  ok(res, { latest, approved: stages.approved(req.params.stage), missing: latest ? stages.missing(req.params.stage, latest.body) : null,
    history: stages.history(req.params.stage).map(v => ({ version: v.version, status: v.status, reason: v.reason, summary: v.summary, created_at: v.created_at })) });
}));
// Every write answers with what Vetto sees about it now (vetto_says), so Vetto speaks in the chat after each step.
const says = about => { try { return insights.list({ about }).filter(i => i.level !== 'good' || about === 'experiments').slice(0, 5); } catch { return []; } };
// What a paid call through a key is about to cost, for the key's own cap (lib/api-keys.js): Vetto writing a stage is one
// Claude call (a few cents, counted at what it cost after); the paid part of a scan is about $0.10.
const RECOMMEND_USD = 0.15, PAID_SCAN_USD = 0.10;
apiRouter.post('/api/v1/stages/:stage', wrap((req, res) => {
  if (Number(req.body?.cost_usd) > 0) keys.guard(req.member.membership_id, Number(req.body.cost_usd));
  const r = stages.save(req.params.stage, req.body || {}, req.member.user_id);
  ok(res, { ...r, vetto_says: says(req.params.stage === 'content' ? 'content' : 'stages') });
}));
apiRouter.post('/api/v1/stages/:stage/recommend', wrap(async (req, res) => {
  const b = req.body || {};
  keys.guard(req.member.membership_id, RECOMMEND_USD);
  // a paid call (phase 3, PR D): on the person's yes in the chat (confirm: true), or inside the brand's standing yes
  if (b.confirm !== true) {
    const held = standing.take('recommend', RECOMMEND_USD, { real: stages.canRecommend() });
    if (held) return ok(res, { needs_yes: true, estimate_usd: RECOMMEND_USD, why: held,
      says: `Vetto's recommendation is one Claude call, about $${RECOMMEND_USD.toFixed(2)}, counted under the brand's cap. Ask the person; on their yes, call again with confirm: true.` });
  }
  // the person's yes to this paid call, given in the chat: the one decision log (lib/decisions.js)
  if (b.confirm === true) decisions.record({ about: 'spend', kind: 'recommend', subject: { type: 'brand_stage', id: String(req.params.stage).slice(0, 40) }, verdict: 'yes',
    what: `Vetto's recommendation for ${String(req.params.stage).slice(0, 40)}, about $${RECOMMEND_USD.toFixed(2)}`, words: b.words || null, userId: req.member.user_id });
  const r = await stages.recommend(req.params.stage, { ask: b.ask, material: b.material }, req.member.user_id);
  ok(res, { ...r, vetto_says: says('stages') });
}));
// The brand's almanac (lib/almanac.js): every chapter with its cards, or the cards that answer q, or one card by id.
apiRouter.get('/api/v1/almanac', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 200), id = String(req.query.id || ''), chapter = String(req.query.chapter || '') || null;
  // What the person removed on the brand page (lib/removed.js) is not returned, and the answer says how many were hidden.
  const hidden = almanac.removedCount(), hiddenSay = removed.hiddenSay(hidden, 'almanac card');
  if (id) { const c = almanac.read(id); if (!c && almanac.isRemoved(id)) return res.status(404).json({ ok: false, error: `Card ${id} was removed by the person on the brand page. Do not bring it back; they can restore it there.` });
    return c ? ok(res, { card: c, hidden_removed: hidden, vetto_hidden: hiddenSay }) : res.status(404).json({ ok: false, error: `No card ${id}. Read the chapters (no id) for the ids.` }); }
  if (q) return ok(res, { q, cards: almanac.search(q, { chapter, limit: 10 }), hidden_removed: hidden, vetto_hidden: hiddenSay });
  const chapters = almanac.chapters().filter(c => !chapter || c.key === chapter);
  ok(res, { chapters, cards: chapters.reduce((t, c) => t + c.cards.length, 0), rule: 'Read here first; ask the person only what the almanac does not hold. Cite a card by its id.', hidden_removed: hidden, vetto_hidden: hiddenSay });
});
// The brand's one next step comes first among the insights (and as next_step): the same step the platform shows.
apiRouter.get('/api/v1/insights', wrap(async (req, res) => {
  const about = req.query.about ? String(req.query.about) : null;
  const step = await brandNext();
  const items = [...(!about || about === 'next' ? [insights.fromNext(step)] : []), ...insights.list({ about })];
  ok(res, { headline: insights.headline(items), next_step: step, insights: items });
}));
apiRouter.post('/api/v1/stages/:stage/decide', wrap((req, res) => {
  const b = req.body || {};
  const chat = req.get('x-vetto-client') === 'mcp' || Boolean(req.get('x-vetto-conversation'));
  ok(res, stages.decide(req.params.stage, { verdict: b.verdict, reason: b.reason, version: b.version, words: b.words,
    said_in: chat ? 'chat' : 'api', request: res.get('X-Vetto-Request') || null, role: req.member.role }, req.member.user_id));
}));

// ---------------------------------------------------------------- money
apiRouter.get('/api/v1/spend', (req, res) => {
  const st = spend.status(), yes = standing.current();
  ok(res, { ...stages.overview().spend_this_month, key_cap: keys.keyCap(req.member.membership_id), costs: stages.costs(),
    ads: { spent_usd: st.ads.spent, cap_usd: st.ads.cap, level: st.ads.level },
    standing_yes: { usd_per_day: yes?.usd_per_day ?? 0, used_today_usd: standing.spentToday(), given_at: yes?.given_at ?? null } });
});
apiRouter.get('/api/v1/route', wrap((req, res) => {
  const q = req.query || {};
  const n = v => (v === undefined || v === '' ? undefined : Number(v));
  if (!router.placed(q.task)) throw Object.assign(new Error(`task: one of ${router.KINDS.join(', ')}.`), { status: 400 });
  ok(res, { route: router.route(String(q.task), { count: n(q.count) ?? 1, seconds: n(q.seconds) ?? 0, characters: n(q.characters) ?? 0, ...(q.input ? { input: String(q.input) } : {}) }) });
}));
apiRouter.post('/api/v1/spend/check', wrap((req, res) => {
  const kind = req.body?.kind === undefined ? 'generation' : req.body.kind;
  // a task: the router prices the call, so the chat quotes the platform's own estimate (model router, PR 3)
  const est = req.body?.task !== undefined && kind !== 'ads' ? stages.estimate(req.body) : null;
  if (est) req.body.usd = est.usd;
  const r = { ...stages.canSpend(req.body?.usd, kind), ...(est ? { estimate: est } : {}) };
  const k = kind === 'ads' ? null : keys.keyCap(req.member.membership_id);   // a key's own cap counts generation only
  if (k && r.allowed) {
    // the key's own guard says it, so the check and the refusal use the same words ("reached", or over what is left)
    try { keys.guard(req.member.membership_id, Number(req.body.usd) || 0); } catch (e) {
      if (e.name !== 'KeyCapError') throw e;
      return ok(res, { allowed: false, why: e.message, key_cap: k });
    }
  }
  ok(res, { ...r, ...(k ? { key_cap: k } : {}) });
}));
// ---------------------------------------------------------------- pictures and video, paid by the platform (lib/media-gen.js)
apiRouter.post('/api/v1/generate', wrap((req, res) => {
  const b = req.body || {};
  if (b.confirm !== true) return ok(res, { needs_yes: true, ...mediaGen.estimate(b, req.member.membership_id),
    next: 'Show the estimate and what will be made; call again with confirm: true and words (the person\'s yes, quoted) only after their yes.' });
  const job = mediaGen.start(b, { userId: req.member.user_id, membershipId: req.member.membership_id, words: b.words, said_in: saidIn(req), request: res.get('X-Vetto-Request') || null });
  ok(res, { job, next: `It is being made: read it with GET /api/v1/generate/${job.id} (a picture takes about a minute, a clip a few minutes).` });
}));
apiRouter.post('/api/v1/generate/:id/piece', wrap(async (req, res) => ok(res, await mediaGen.linkPiece(req.params.id, req.body?.piece, req.member.user_id))));
apiRouter.get('/api/v1/generate', wrap((req, res) => ok(res, { jobs: mediaGen.list({ limit: req.query?.limit }) })));
apiRouter.get('/api/v1/generate/:id', wrap((req, res) => ok(res, { job: mediaGen.get(req.params.id) })));
apiRouter.get('/api/v1/generate/:id/files/:n', wrap((req, res) => {
  const f = mediaGen.fileOf(req.params.id, req.params.n);
  res.type(f.type).set('Content-Disposition', `attachment; filename="${f.name}"`).sendFile(path.basename(f.path), { root: path.dirname(f.path) });
}));
// ---------------------------------------------------------------- bake-offs (lib/bakeoffs.js, model router PR 6)
apiRouter.get('/api/v1/bakeoffs', wrap((req, res) => ok(res, { bakeoffs: bakeoffs.list({ kind: req.query?.kind || null }) })));
apiRouter.post('/api/v1/bakeoffs/estimate', wrap((req, res) => {
  const { kind, candidates, ...size } = req.body || {};
  const num = v => (v === undefined || v === '' ? undefined : Number(v));
  ok(res, { estimate: bakeoffs.estimate({ kind, candidates: Array.isArray(candidates) ? candidates : [], inputTokens: num(size.inputTokens), outputTokens: num(size.outputTokens),
    count: num(size.count) ?? 1, seconds: num(size.seconds) ?? 0, ...(size.input ? { input: String(size.input) } : {}) }) });
}));
apiRouter.post('/api/v1/bakeoffs', wrap((req, res) => ok(res, { bakeoff: bakeoffs.record({ ...(req.body || {}), userId: req.member.user_id }) })));
apiRouter.post('/api/v1/bakeoffs/:id/decide', wrap((req, res) => ok(res, { bakeoff: bakeoffs.decide(req.params.id, { winner: req.body?.winner, words: req.body?.words,
  userId: req.member.user_id, said_in: saidIn(req) }) })));
apiRouter.post('/api/v1/costs', wrap((req, res) => {
  keys.guard(req.member.membership_id, Number(req.body?.usd) || 0);
  ok(res, { cost: stages.addCost(req.body || {}, req.member.user_id) });
}));

// ---------------------------------------------------------------- pieces and their states (lib/pieces.js)
// Said in the chat when the MCP sends it (like a stage's yes): the decision log keeps where the words were said.
const saidIn = req => (req.get('x-vetto-client') === 'mcp' || Boolean(req.get('x-vetto-conversation')) ? 'chat' : 'api');
apiRouter.get('/api/v1/pieces', wrap((req, res) => {
  const q = req.query || {};
  ok(res, pieces.list({ batch: q.batch ?? null, state: q.state ? String(q.state) : null, made_in: q.made_in ? String(q.made_in) : null, goal: q.goal ?? null, limit: q.limit }));
}));
apiRouter.get('/api/v1/batches', wrap((req, res) => ok(res, pieces.batches({ goal: req.query?.goal ?? null, limit: req.query?.limit }))));
apiRouter.post('/api/v1/batches/:id', wrap((req, res) => {
  if (req.body?.goal === undefined) throw Object.assign(new Error('goal: the id of the goal the batch is for (GET /api/v1/goals).'), { status: 400 });
  ok(res, { batch: pieces.setBatchGoal(req.params.id, req.body.goal) });
}));
apiRouter.get('/api/v1/pieces/:id', wrap((req, res) => ok(res, { piece: pieces.get(req.params.id) })));
apiRouter.post('/api/v1/pieces', wrap((req, res) => {
  const { proposed, ...piece } = pieces.create(req.body || {}, req.member.user_id, { said_in: saidIn(req), request: res.get('X-Vetto-Request') || null });
  ok(res, proposed ? { piece, proposed: true, note: pieces.PROPOSED_NOTE } : { piece });
}));
// How a piece was made (lib/piece-record.js), the same row as the brand page's "How it was made".
apiRouter.get('/api/v1/pieces/:id/record', wrap((req, res) => {
  const p = pieces.get(req.params.id, { history: false });
  ok(res, { piece: p.id, code: p.code, made: p.made, ...(p.made ? {} : { note: 'Not recorded. Vetto does not guess how a piece was made: say it with POST /api/v1/pieces/:id/record.' }) });
}));
apiRouter.post('/api/v1/pieces/:id/record', wrap((req, res) => {
  const p = pieces.get(req.params.id, { history: false });
  const r = pieceRecord.write(p.id, req.body || {}, { userId: req.member.user_id, title: p.script || p.code });
  ok(res, { piece: p.id, code: p.code, made: r && (({ id, ref, ...m }) => m)(r), shows_on: 'Brand → Page → Pieces' });
}));
apiRouter.post('/api/v1/pieces/:id/state', wrap(async (req, res) => {
  const b = req.body || {};
  ok(res, await pieces.move(req.params.id, { state: b.state, words: b.words, reason: b.reason, post: b.post, account: b.account, said_in: saidIn(req), said_by: b.said_by, skip_brief: b.skip_brief, request: res.get('X-Vetto-Request') || null }, req.member.user_id));
}));
apiRouter.post('/api/v1/pieces/:id/post', wrap(async (req, res) => {
  ok(res, await pieces.recordPost(req.params.id, req.body || {}, req.member.user_id, { said_in: saidIn(req), request: res.get('X-Vetto-Request') || null }));
}));
apiRouter.get('/api/v1/pieces/:id/measure', wrap((req, res) => ok(res, postCheckpoints.forPiece(req.params.id))));
apiRouter.get('/api/v1/checkpoints', wrap((req, res) => ok(res, postCheckpoints.due())));
apiRouter.post('/api/v1/checkpoints', wrap((req, res) => ok(res, postCheckpoints.enter(req.body || {}, req.member.user_id, { said_in: saidIn(req) }))));
// The reader the check needs, with the frame's id filled in: run it with use_figma (or in the plugin), send what it returns.
apiRouter.get('/api/v1/figma/reader', wrap((req, res) => ok(res, { node: String(req.query?.node || ''), code: figmaCheck.reader(req.query?.node) })));
// One checker for a Figma frame (lib/figma-check.js): the plugin and Claude send what lib/figma-read-piece.txt read; the brand's facts
// come from Vetto (the kit's and the approved look's fonts, the piece's approved brief). Free, writes nothing; it flags.
apiRouter.get('/api/v1/figma/jobs', wrap((req, res) => ok(res, figmaJobs.list({ state: req.query?.state || null, limit: req.query?.limit }))));
apiRouter.post('/api/v1/figma/jobs', wrap((req, res) => ok(res, { job: figmaJobs.create(req.body || {}, req.member.user_id) })));
apiRouter.get('/api/v1/figma/jobs/:id', wrap((req, res) => ok(res, { job: figmaJobs.get(req.params.id) })));
apiRouter.post('/api/v1/figma/jobs/:id/take', wrap((req, res) => ok(res, { job: figmaJobs.take(req.params.id, req.body || {}, req.member.user_id) })));
apiRouter.post('/api/v1/figma/jobs/:id/done', wrap(async (req, res) => ok(res, await figmaJobs.done(req.params.id, req.body || {}, req.member.user_id))));
apiRouter.post('/api/v1/figma/jobs/:id/drop', wrap((req, res) => ok(res, { job: figmaJobs.drop(req.params.id, req.body || {}, req.member.user_id) })));
apiRouter.post('/api/v1/pieces/:id/check', wrap((req, res) => {
  const piece = pieces.get(req.params.id, { history: false });
  let brief = null;
  try { brief = briefs.ofPiece(piece); } catch { brief = null; }
  let kitFonts = [];
  try { kitFonts = Object.values(fontsOf()).map(f => f.family); } catch { kitFonts = []; }
  const look = stages.approved('look');
  const facts = figmaCheck.factsFor({ kitFonts, lookFonts: (look?.body?.fonts || []).map(f => f?.name), lookColours: look?.body?.colours || [], brief: brief?.state === 'approved' ? brief : null,
    mascot: (() => { try { return brandCtx().identity?.mascot?.name || null; } catch { return null; } })() });
  const spec = req.body?.spec;
  const found = figmaCheck.check(spec, facts);
  ok(res, { piece: { id: piece.id, code: piece.code }, check: figmaCheck.summary(spec, found), facts });
}));
apiRouter.post('/api/v1/pieces/:id/files', wrap((req, res) => ok(res, { piece: pieces.addFiles(req.params.id, req.body?.files, req.member.user_id) })));
// The brief before a design piece, and a brand's AI avatar (lib/briefs.js): fields, what is missing, the next question,
// and the person's yes. A page has none: Vetto makes no web pages yet.
const briefTarget = r => (r.target === 'piece' ? { target: 'piece', piece: pieces.get(r.target_id, { history: false }) } : { target: r.target, id: r.id });
apiRouter.get('/api/v1/pieces/:id/brief', wrap((req, res) => ok(res, { brief: briefs.ofPiece(pieces.get(req.params.id, { history: false })) })));
apiRouter.post('/api/v1/pieces/:id/brief', wrap((req, res) => ok(res, { brief: briefs.write({ target: 'piece', piece: pieces.get(req.params.id, { history: false }) }, req.body || {}, req.member.user_id, { said_in: saidIn(req), request: res.get('X-Vetto-Request') || null }) })));
apiRouter.post('/api/v1/briefs', wrap((req, res) => {
  const t = String(req.body?.target || '').toLowerCase();
  if (t === 'page') throw Object.assign(new Error(briefs.CANNOT_PAGE), { status: 422 });
  if (t !== 'avatar') throw Object.assign(new Error('target: "avatar" (a piece\'s brief is at POST /api/v1/pieces/:id/brief).'), { status: 400 });
  ok(res, { brief: briefs.write({ target: 'avatar' }, req.body || {}, req.member.user_id, { said_in: saidIn(req), request: res.get('X-Vetto-Request') || null }) });
}));
apiRouter.get('/api/v1/briefs/:id', wrap((req, res) => ok(res, { brief: briefs.get(req.params.id) })));
apiRouter.post('/api/v1/briefs/:id', wrap((req, res) => {
  const b = briefs.get(req.params.id);
  ok(res, { brief: briefs.write(briefTarget(b), req.body || {}, req.member.user_id, { said_in: saidIn(req), request: res.get('X-Vetto-Request') || null }) });
}));
// The reference picker (lib/references.js): candidates from what Vetto holds, and the person's picks.
apiRouter.get('/api/v1/references', wrap((req, res) => {
  const q = req.query;
  const r = references.candidates({ purpose: q.purpose || 'brief', brief: q.brief || null, set_id: q.set_id || null, ask: q.ask || '', q: q.q || '',
    sources: q.sources ? String(q.sources).split(',').filter(Boolean) : null, limit: q.limit });
  // A scan image the person removed on the brand page is not offered, by its id or by its link or picture.
  const { ids, links } = removed.removedScanLinks(id => scans.content(scans.scan(id, B(), { bundle: true })?.bundle, ''));
  const hit = c => ids.has(String(c.id)) || (c.url && links.has(c.url)) || (c.thumb && links.has(c.thumb));
  const cards = r.cards.filter(c => !hit(c)), hidden = r.cards.length - cards.length;
  ok(res, { ...r, cards, hidden_removed: hidden, vetto_hidden: removed.hiddenSay(hidden, 'picture') });
}));
apiRouter.get('/api/v1/references/picks', wrap((req, res) => ok(res, { picks: references.picks({ brief: req.query.brief || null, set_id: req.query.set_id || null, purpose: req.query.purpose || null, limit: req.query.limit }) })));
apiRouter.post('/api/v1/references/picks', wrap((req, res) => ok(res, references.recordPick(req.body || {}, req.member.user_id,
  { said_in: saidIn(req), said_by: req.body?.said_by, request: res.get('X-Vetto-Request') || null }))));
// The taste game (lib/taste-play.js, routes/taste-game.js): the same play as the page. The chat shows each card (its
// words: palette, font, layout and colours) or sends the person to the page to see them drawn; only the person picks.
const TASTE_HOW = 'Show the two cards (their colours, font and layout), or send the person to play_url to see them drawn. Ask "Which feels more like you?" and pass their own pick: left, right, or neither with their reason. At the end, the 3 of the grid they would post. Only the person picks: said_by "person". Free: nothing is generated or paid.';
const tasteOut = v => ({ ...v, play_url: `${config.baseUrl}/core/taste`, how: TASTE_HOW,
  cards: (v.cards || []).map(c => ({ id: c.id, title: c.title, axes: c.axes, colours: c.draw ? { bg: c.draw.bg, ink: c.draw.ink, accent: c.draw.accent } : null, font: c.draw?.font || null, layout: c.draw?.layout || null })) });
apiRouter.get('/api/v1/taste', wrap((req, res) => {
  const now = tastePlay.current();
  ok(res, { playing: Boolean(now), ...(now ? tasteOut(tastePlay.view(now)) : { play_url: `${config.baseUrl}/core/taste`, how: 'No game going on: start one (POST /api/v1/taste/start, vetto_taste_game start: true).' }), last: tastePlay.result() });
}));
apiRouter.post('/api/v1/taste/start', wrap((req, res) => {
  const now = tastePlay.current() || tastePlay.start(req.member.user_id);
  ok(res, { playing: true, ...tasteOut(tastePlay.view(now)) });
}));
apiRouter.post('/api/v1/taste/pick', wrap((req, res) => {
  const b = req.body || {};
  const p = Array.isArray(b.grid) ? { grid: b.grid } : { n: b.n, pick: b.pick, reason: b.reason };
  ok(res, tasteOut(tastePlay.pick(p, req.member.user_id, { said_in: saidIn(req), said_by: b.said_by, request: res.get('X-Vetto-Request') || null })));
}));
apiRouter.post('/api/v1/pieces/:id/costs', wrap((req, res) => {
  keys.guard(req.member.membership_id, Number(req.body?.usd) || 0);
  ok(res, pieces.addCost(req.params.id, req.body || {}, req.member.user_id));
}));

// ---------------------------------------------------------------- the step log (lib/steps.js): read only
apiRouter.get('/api/v1/steps', wrap((req, res) => {
  const q = req.query || {};
  const source = ['app', 'api', 'mcp'].includes(q.source) ? q.source : null;
  ok(res, { work: steps.work(B(), { limit: q.limit, conversation: q.conversation ? String(q.conversation).slice(0, 120) : null, source }) });
}));

// ---------------------------------------------------------------- the decision log (lib/decisions.js): read only
const listOf = v => (v === undefined || v === null || v === '' ? null : String(v).split(',').map(x => x.trim()).filter(Boolean));
apiRouter.get('/api/v1/decisions', wrap((req, res) => {
  const q = req.query || {};
  ok(res, { decisions: decisions.listDecisions({ brand: B(), about: listOf(q.about), since: q.since ? String(q.since) : null, until: q.until ? String(q.until) : null,
    verdict: listOf(q.verdict), subject: q.subject_type ? { type: String(q.subject_type), id: q.subject_id ?? null } : null, limit: q.limit }) });
}));

// A yes, in the person's words, to the brand's current goal, caps or way: one row in the log, no value changed.
// { about: "goal"|"caps"|"way", words, said_by?: "person" }. An agent passing on a person's own words says said_by "person".
apiRouter.post('/api/v1/decisions/confirm', wrap(async (req, res) => {
  const intake = await import('../lib/intake.js');
  const b = req.body || {};
  ok(res, intake.confirmCurrent(B(), { about: b.about, words: b.words, said_by: b.said_by, said_in: saidIn(req), userId: req.member.user_id }));
}));

// ---------------------------------------------------------------- the brand scan (lib/brand-scan.js)
const scanOut = s => s && ({ ...s, found: scans.found(s) });
apiRouter.post('/api/v1/scan', wrap(async (req, res) => {
  const b = req.body || {};
  const paid = b.paid === true;
  if (paid && !approverKey(req.member)) return res.status(403).json({ ok: false, error: 'Only the brand\'s owner, or an approver the owner named, turns on the paid part of a scan.' });
  if (paid) keys.guard(req.member.membership_id, PAID_SCAN_USD);
  // the owner's yes to the paid part, given in the chat: the one decision log (lib/decisions.js)
  if (paid) decisions.record({ about: 'spend', kind: 'paid_scan', subject: { type: 'scan', id: '' }, verdict: 'yes', what: `the paid part of a brand scan, about $${PAID_SCAN_USD.toFixed(2)}`,
    words: b.words || null, userId: req.member.user_id });
  // the accounts given at the onboarding when none come here: a brand with only an Instagram is scanned from it (phase 3, PR E)
  const given = parsed('answers', {})?.have || {};
  const handles = b.handles || ((given.pick || []).includes('social') && given.accounts) || null;
  const scan = await scans.start(B(), { link: b.link || brandSetting(B(), 'link'), handles, name: b.name || req.brand?.name || '', paid, userId: req.member.user_id });
  ok(res, { scan: scanOut(scan), paid_ready: scans.paidReady(), paid_note: scans.paidNote() });
}));
apiRouter.get('/api/v1/scan', (req, res) => ok(res, { latest: scanOut(scans.latest(B())), past: scans.list(B()), paid_ready: scans.paidReady(), paid_note: scans.paidNote() }));
// One scan. By default it is small: the scan, its summary and the first page of its content (no caption or transcript).
// ?platform= instagram|tiktok|…  ?limit= &cursor= (next_cursor of the last page)  ?fields=url,thumb,text,…  ?item=<id or url> one item with
// everything, its picture link included  ?full=1 the whole evidence bundle (large: tens to hundreds of KB).
apiRouter.get('/api/v1/scan/:id', wrap((req, res) => {
  const q = req.query || {};
  const s = scans.scan(req.params.id, B(), { bundle: true });
  if (!s) return res.status(404).json({ ok: false, error: 'No such scan.' });
  // What the person removed on the brand page (lib/removed.js) is left out of every read of the scan, and the answer says how many.
  const gone = removed.removedScanIds(), mine = c => !gone.has(String(c.id));
  const all = s.bundle?.content || [], hidden = gone.size ? all.filter(c => !mine(c)).length : 0;
  const bundle = gone.size && s.bundle ? { ...s.bundle, content: all.filter(mine) } : s.bundle;
  const hid = { hidden_removed: hidden, vetto_hidden: removed.hiddenSay(hidden, 'scan image') };
  if (q.full === '1' || q.full === 'true') return ok(res, { scan: scanOut(bundle === s.bundle ? s : { ...s, bundle }), ...hid });
  const { bundle: _b, vetoedContent, vetoedFounders, ...light } = s;
  if (q.item && gone.size && all.some(c => !mine(c) && (c.id === String(q.item) || c.url === String(q.item)))) return res.status(404).json({ ok: false, error: 'That image was removed by the person on the brand page. Do not bring it back; they can restore it there.' });
  const content = scans.contentPage(bundle, { platform: q.platform, limit: q.limit, cursor: q.cursor, fields: q.fields, item: q.item });
  if (q.item && !content) return res.status(404).json({ ok: false, error: 'No such item in this scan. Read a page of content first, then pass an id or a url.' });
  ok(res, { scan: scanOut(light), content, ...hid, then: content?.next_cursor ? `More: the same call with cursor ${content.next_cursor}.` : undefined });
}));
apiRouter.post('/api/v1/scan/:id/mark', wrap((req, res) => {
  const b = req.body || {};
  ok(res, { mark: scans.mark(req.params.id, B(), { kind: b.kind, key: b.key, mark: b.mark, label: b.label, userId: req.member.user_id }),
    then: 'After the marks, POST /api/v1/scan/:id/update has Vetto write what it found again without what was vetoed.' });
}));
apiRouter.post('/api/v1/scan/:id/update', wrap((req, res) => ok(res, { scan: scanOut(scans.rewrite(req.params.id, B())) })));

// ---------------------------------------------------------------- the brand page's precedents and identity (lib/brandpage.js)
// One set of data with Brand → Page: what is written here shows there ("via chat (MCP)"), and what is set there is read here.
const chatWho = req => ({ by: one('SELECT name FROM users WHERE id = ?', req.member.user_id)?.name || '', how: 'chat' });
apiRouter.get('/api/v1/precedents', wrap((req, res) => {
  const batch = req.query?.batch;
  if (batch) { const id = brandPage.batchId(batch); if (!id) return res.status(404).json({ ok: false, error: `No batch ${String(batch).slice(0, 40)} in this brand (GET /api/v1/batches).` }); }
  ok(res, { precedents: brandPage.followedBy(batch || null), ...(batch ? { batch: brandPage.batchId(batch) } : {}),
    note: 'Precedents, not rules: the default is what the brand usually does, a batch can pick another option, and a person can break one for a piece. Follow what a batch follows (value) when you make something for it.', page: 'Brand → Page → Precedents' });
}));
// { t, opts, def?, why? } adds one · { ref, default } sets the brand's default · { batch, ref, value } a batch's own option · { batch, reset: true } all defaults
apiRouter.post('/api/v1/precedents', wrap((req, res) => {
  const b = req.body || {}, who = chatWho(req);
  if (b.reset === true && b.batch !== undefined) brandPage.resetBatch(b.batch);
  else if (b.batch !== undefined && b.ref !== undefined) brandPage.pickFor(b.batch, b.ref, b.value, who);
  else if (b.ref !== undefined && b.default !== undefined) brandPage.setDefault(b.ref, b.default, who);
  else if (b.t !== undefined) brandPage.addPrecedent({ t: b.t, opts: b.opts, def: b.default, why: b.why }, who);
  else throw Object.assign(new Error('Say what to do: t and opts (add a precedent), ref and default (the brand\'s default), batch and ref and value (a batch\'s own option), or batch and reset: true.'), { status: 400 });
  ok(res, { precedents: brandPage.followedBy(b.batch ?? null), ...(b.batch !== undefined ? { batch: brandPage.batchId(b.batch) } : {}) });
}));
// Identity: the kit's look (colours, fonts, logo) is read as the Brand book holds it. A proposal from the chat is kept for the
// page, marked "proposed"; with the person's own yes (said_by "person" and words) it is written into the Brand book itself.
apiRouter.get('/api/v1/identity', wrap((req, res) => {
  const S = brandPage.load();
  const part = k => { const v = S.id.get(k); if (!v) return null; const { id, ref, ...m } = v; return m; };
  ok(res, { colours: part('colours'), fonts: part('fonts'), logo: part('logo'), monogram: part('monogram'), look: part('look'), page: 'Brand → Page → Identity', book: 'Brand → Book' });
}));
apiRouter.post('/api/v1/identity', wrap((req, res) => {
  const b = req.body || {}, who = chatWho(req);
  const hex = v => /^#[0-9a-f]{6}$/i.test(String(v || '').trim());
  const colours = (Array.isArray(b.colours) ? b.colours : []).filter(c => hex(c?.hex)).slice(0, 16);
  const fonts = (Array.isArray(b.fonts) ? b.fonts : []).filter(f => String(f?.name || '').trim()).slice(0, 3);
  if (Array.isArray(b.colours) && b.colours.length && !colours.length) throw Object.assign(new Error('colours: each as { name, hex: "#RRGGBB", role? }.'), { status: 400 });
  const person = b.said_by === 'person' && String(b.words || '').trim();
  let kit = null;
  if (colours.length || fonts.length) {
    if (person) {
      kit = handoff.apply('look', { colours: colours.map(c => ({ name: c.name, hex: String(c.hex).toUpperCase(), role: c.role || c.name })), fonts: fonts.map(f => ({ name: f.name, use: f.use || '' })) }, { version: 'chat', userId: req.member.user_id });
      if (kit?.error) throw Object.assign(new Error(kit.error), { status: 422 });
      for (const k of ['colours', 'fonts']) brandPage.drop('identity', k);
    } else {
      if (colours.length) brandPage.put('identity', 'colours', { list: colours.map(c => [String(c.name || c.hex).slice(0, 60), String(c.hex).toUpperCase()]) }, who);
      if (fonts.length) brandPage.put('identity', 'fonts', { display: String(fonts[0].name).slice(0, 80), reading: String((fonts[1] || fonts[0]).name).slice(0, 80) }, who);
    }
  }
  for (const k of ['look', 'monogram', 'logo']) {
    const v = k === 'look' ? b.look : b[`${k}_note`];
    if (v !== undefined && String(v).trim()) brandPage.put('identity', k, k === 'look' ? { text: String(v).trim().slice(0, 300) } : { name: String(v).trim().slice(0, 120) }, who);
  }
  brandPage.logChange(`${who.by || 'The chat'} ${person && kit ? 'wrote the identity into the Brand book' : 'proposed an identity'}`, who);
  const S = brandPage.load();
  ok(res, { saved: person && kit ? 'in the Brand book' : 'as a proposal on the brand page', ...(kit ? { brand_book: kit } : {}),
    identity: { colours: S.id.get('colours')?.list || [], fonts: S.id.get('fonts') || null },
    ...(!person && (colours.length || fonts.length) ? { next: 'It goes into the Brand book (and into every piece) only on the person\'s own yes: call again with said_by "person" and their words, quoted.' } : {}) });
}));

// ---------------------------------------------------------------- Design MCP (lib/design-questions.js)
apiRouter.get('/api/v1/design/questions', wrap((req, res) => ok(res, { questions: design.questionsFor(B()) })));
const designKey = req => ({ brandId: B(), keyId: req.member.membership_id });
apiRouter.post('/api/v1/design/review', wrap(async (req, res) => ok(res, await design.review(req.body?.page, designKey(req)))));
apiRouter.post('/api/v1/design/plan', wrap(async (req, res) => {
  const b = req.body || {};
  ok(res, await design.plan({ review_id: b.review_id, request: b.request, look: b.look }, designKey(req)));
}));
apiRouter.post('/api/v1/design/check', wrap(async (req, res) => {
  const b = req.body || {};
  ok(res, await design.check({ review_id: b.review_id, html: b.html, plan_id: b.plan_id }, designKey(req)));
}));

// ---------------------------------------------------------------- Lens, read-only (lib/lens-api.js)
apiRouter.get('/api/v1/lens', wrap((req, res) => ok(res, lens.overview())));
apiRouter.get('/api/v1/lens/trends', wrap((req, res) => ok(res, lens.trendList({ limit: req.query.limit }))));
apiRouter.get('/api/v1/lens/saves', wrap((req, res) => ok(res, lens.saveList({ limit: req.query.limit, kind: String(req.query.kind || 'save') }))));
apiRouter.get('/api/v1/lens/saves/:id', wrap((req, res) => ok(res, { save: lens.saveOne(req.params.id) })));
apiRouter.get('/api/v1/lens/patterns', wrap((req, res) => ok(res, lens.patternGroups({ by: String(req.query.by || 'hook_type'), source: String(req.query.source || 'all'), examples: req.query.examples }))));
apiRouter.get('/api/v1/lens/tensions', wrap((req, res) => ok(res, lens.tensionList({ evidence: req.query.evidence }))));
apiRouter.get('/api/v1/lens/accounts', wrap((req, res) => ok(res, lens.accountList({ limit: req.query.limit }))));
apiRouter.get('/api/v1/lens/accounts/:key', wrap((req, res) => ok(res, { account: lens.accountOne(req.params.key) })));
apiRouter.get('/api/v1/lens/ads', wrap((req, res) => ok(res, lens.adList({ q: req.query.q, channel: req.query.channel || '', format: req.query.format || '', limit: req.query.limit }))));
// The radar widened (3 Dec 2026): suggestions with their sources (free), the person's yes into the kit, a scan on demand.
apiRouter.get('/api/v1/lens/suggest', wrap((req, res) => ok(res, lens.suggest())));
apiRouter.post('/api/v1/lens/watch', wrap((req, res) => {
  const b = req.body || {};
  ok(res, lens.watch({ add_terms: b.add_terms, remove_terms: b.remove_terms, add_accounts: b.add_accounts, remove_accounts: b.remove_accounts }));
}));
// A scan spends treg money: like the paid brand scan, only the owner confirms it, within the key's own cap.
apiRouter.post('/api/v1/lens/scan', wrap(async (req, res) => {
  const b = req.body || {};
  const ask = { terms: b.terms, accounts: b.accounts, confirm: b.confirm === true };
  if (ask.confirm) {
    if (!approverKey(req.member)) return res.status(403).json({ ok: false, error: 'Only the brand\'s owner, or an approver the owner named, confirms a paid scan.' });
    keys.guard(req.member.membership_id, lens.scanPlan(b.terms !== undefined || b.accounts !== undefined ? { terms: b.terms || [], accounts: b.accounts || [] } : null).at_most_usd);
  }
  ok(res, await lens.scanNow(ask));
}));

// ---------------------------------------------------------------- the talk before a plan (lib/talk.js)
// A research ask points to the research stage (lib/talk.js); an incomplete kit is said in words, with where to fill it.
const kitSays = t => (t.reply?.kit ? ` ${t.reply.note} Where to fill it in: ${t.reply.kit.href} (or vetto_brand_questions).` : '');
const DATA_SAYS = {
  status: 'Say Vetto\'s answer as it is (every number in it is in Vetto\'s data) and send the person the goal\'s page (talk.link). For the whole view: vetto_scoreboard { goal: "main" }.',
  next: 'Say the next step with its why and send the person its link (talk.link). It is the same step as next_step in vetto_test_file and the Start page.',
  post: 'Vetto never posts by itself: the person posts. Once it is out, record the post with vetto_piece_post and its link. Never call a posting tool on this request.',
};
const talkOut = t => ({ talk: talk.view(t), vetto_says: (t.reply?.kind === 'research' && t.status !== 'made'
  ? `Say what Vetto will look at and send the person the research stage (research.href). To do the research in the chat: vetto_method { stage: "research" }, the skills ${t.reply.research.in_claude.skills.join(' and ')}, then vetto_save_stage; or vetto_recommend { stage: "research" } after the person's yes to about $${talk.RECOMMEND_USD.toFixed(2)}. Never ask which pieces to make for it.`
  : DATA_SAYS[t.reply?.kind] && t.status !== 'made' ? DATA_SAYS[t.reply.kind]
    : t.status === 'ready' ? `Show each way with its why, steps, stops and cost${(t.reply?.ways || []).some(w => w.price) ? ', and its price as it is (the model Vetto recommends first, the cheaper one and the difference)' : ''}; on the person\'s pick, POST /api/v1/talks/:id/pick.`
      : t.status === 'made' ? 'The plan is drawn: send the person its link. Before any money it says back what Vetto understood and asks "Right?"; its cost stop offers the models.'
        : t.reply?.halves ? 'Two requests: ask the person Vetto\'s question (which to start with; its options as taps), then send their answer as the next turn.'
          : 'Ask the person Vetto\'s question (its options as taps), then send their answer as the next turn.')
  + kitSays(t) + (t.reply?.cost ? ` Pass on the cost line: "${t.reply.cost.line}"` : '') + (t.reply?.by === 'words' && t.reply?.note && !t.reply?.kit ? ` Tell the person: ${t.reply.note}` : '') });
// The talk thinks with Claude under the brand's content cap, the same from the page and from here (decision of 9 Dec
// 2026): no confirm, a cost line and a spend record each turn; the key's own cap is asked too. Without Claude (no key, a
// cap reached) it answers by plain words and says why. said_by: whose words these are (person | agent), as other writes.
apiRouter.post('/api/v1/talks', wrap(async (req, res) => {
  const b = req.body || {};
  const t = await talk.say(b.talk ? Number(b.talk) : null, b.text, { userId: req.member.user_id, saidIn: saidIn(req), saidBy: b.said_by ?? null,
    keyGuard: usd => keys.guard(req.member.membership_id, usd), attachments: Array.isArray(b.attachments) ? b.attachments : null });
  ok(res, talkOut(t));
}));

// ---------------------------------------------------------------- what a person sends (lib/attachments.js)
// A file comes as multipart (the MCP reads it on the person's machine and sends it); a link ({ url }) is read from a later
// step of the build (sites, posts, Figma), and says so. Nothing is paid here: the file is read in the next turn.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: att.FILE_MB * 1024 * 1024, files: att.TURN_MAX } });
const takeFiles = (req, res, next) => upload.array('file', att.TURN_MAX)(req, res, e => {
  if (!e) return next();
  const words = { LIMIT_FILE_SIZE: `A file may be at most ${att.FILE_MB} MB (a picture ${att.IMAGE_MB}, an Office file ${att.OFFICE_MB}).`, LIMIT_FILE_COUNT: `Send at most ${att.TURN_MAX} files at once.`, LIMIT_UNEXPECTED_FILE: 'Send the files as file.' };
  res.status(e.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ ok: false, error: words[e.code] || e.message });
});
const attachSays = (t, refs) => `Tell the person ${refs.join(', ')} ${refs.length === 1 ? 'is' : 'are'} in the talk. ${att.READ_BY} Then send their words as the next turn, POST /api/v1/talks { talk: ${t.id}, text, attachments: ${JSON.stringify(refs)} } (vetto_talk with talk and attachments); reading costs about $${att.estimate(att.forTurn(t.id), talk.TALK_USD).toFixed(3)} with that turn, under the content cap, no stop.`;
apiRouter.post('/api/v1/attachments', takeFiles, wrap(async (req, res) => {
  const b = req.body || {};
  const files = (req.files || []).map(f => ({ name: f.originalname, mime: f.mimetype, buffer: f.buffer }));
  if (!files.length && !b.url) return res.status(400).json({ ok: false, error: 'Send a picture or a document as file (multipart), or a link as url.' });
  const t0 = b.talk ? talk.get(Number(b.talk)) : null;
  if (b.talk && !t0) return res.status(404).json({ ok: false, error: 'No such talk in this brand.' });
  if (t0?.status === 'made') return res.status(409).json({ ok: false, error: 'This talk already has its plan. Send the files without talk: a new talk starts.' });
  // a link (a site, a TikTok or Instagram post): checked before a talk is opened, then read (a site, free) or saved (a post)
  if (!files.length) {
    att.checkLink(b.url);
    const t = t0 || talk.open(req.member.user_id);
    const a = await att.addLink(t.id, String(b.url), { userId: req.member.user_id, note: b.note || null });
    const extra = a.kind === 'post' ? (a.got?.duplicate ? ' It was already saved in Radar: the same save, not analysed again.' : ` It is saved in Radar, not read yet: saving spends nothing. Reading it (its analysis) costs about $${(att.view(a).read_usd ?? 0).toFixed(2)}: say the estimate and read it only after the person's yes (POST /api/v1/talks/${t.id}/attachments/${a.ref}/read, vetto_read_post, with their words). Ask the person why this one (the sound, the picture, the trend, the words) unless they said it.`)
      : a.kind === 'site' && a.got ? ` Vetto read the page free; it is ${a.got.role === 'brand' ? 'the brand\'s own site' : 'a reference (another brand\'s site): never facts about this brand'}.` : '';
    return ok(res, { talk: t.id, attachments: [att.view(a)], vetto_says: `${attachSays(t, [a.ref])}${extra}` });
  }
  att.check(files, { talkId: t0?.id ?? null });
  const t = t0 || talk.open(req.member.user_id);
  const rows = await att.add(t.id, files, { userId: req.member.user_id, note: b.note || null, pages: b.pages ? String(b.pages) : null });
  ok(res, { talk: t.id, attachments: rows.map(att.view), vetto_says: attachSays(t, rows.map(a => a.ref)) });
}));
apiRouter.get('/api/v1/talks/:id/attachments', (req, res) => {
  const t = talk.get(req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'No such talk in this brand.' });
  const rows = att.list(t.id, { removed: true });
  ok(res, { talk: t.id, attachments: rows.map(att.view), keep_days: att.KEEP_DAYS,
    vetto_says: `Show each file with its number and its state as it is (never "done"); what was read is in read, with its source. A file is deleted ${att.KEEP_DAYS} days after it was sent; what was read stays.` });
});
apiRouter.post('/api/v1/talks/:id/attachments/:ref/read', wrap((req, res) => {
  const t = talk.get(req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'No such talk in this brand.' });
  const b = req.body || {};
  const out = att.readPost(t.id, req.params.ref, { userId: req.member.user_id, words: b.words, saidIn: 'chat' });
  const a = out.attachment;
  ok(res, { talk: t.id, ...out, vetto_says: out.started ? `Tell the person ${a.ref} is being read in Radar (#${a.radar}), about $${out.usd.toFixed(2)} under the content cap; its reading comes in a few minutes (vetto_attachments shows it). Their yes is in the decision log.`
    : `Tell the person ${a.ref} is already ${out.already} in Radar: nothing new was spent.` });
}));
apiRouter.post('/api/v1/talks/:id/attachments/:ref/keep', wrap((req, res) => {
  const t = talk.get(req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'No such talk in this brand.' });
  const b = req.body || {};
  const out = att.keep(t.id, req.params.ref, { facts: b.facts ?? [], as: String(b.as || 'fact'), userId: req.member.user_id });
  const a = out.attachment;
  ok(res, { talk: t.id, ...out, vetto_says: out.look ? `Tell the person the look ${a.ref} shows is proposed as version ${out.look.version} of the look stage: it counts only after their yes there (vetto_decide), and Vetto did not pick a logo.`
    : a.kept_as === 'reference' ? `Tell the person ${a.ref} is kept as a reference for the pieces, not as facts about the brand.`
    : `Tell the person ${out.kept} ${out.kept === 1 ? 'fact' : 'facts'} from ${a.ref} ${out.kept === 1 ? 'is' : 'are'} now in what Vetto knows (vetto_almanac), each with its source; what they did not tick stays only in the talk.` });
}));
apiRouter.post('/api/v1/talks/:id/attachments/:ref/remove', wrap((req, res) => {
  const t = talk.get(req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'No such talk in this brand.' });
  ok(res, { talk: t.id, attachment: att.remove(t.id, req.params.ref, { userId: req.member.user_id }) });
}));
apiRouter.get('/api/v1/talks/:id', (req, res) => {
  const t = talk.get(req.params.id);
  return t ? ok(res, talkOut(t)) : res.status(404).json({ ok: false, error: 'No such talk in this brand.' });
});
apiRouter.post('/api/v1/talks/:id/pick', wrap((req, res) => {
  const b = req.body || {};
  const { talk: t, flow } = talk.pick(req.params.id, String(b.way || ''), { userId: req.member.user_id, words: b.words, said_by: b.said_by });
  ok(res, { ...talkOut(t), flow: { id: flow.id, name: flow.name, steps: flow.nodes.map(n => n.kind), path: `/flows/${flow.id}` } });
}));

// ---------------------------------------------------------------- a plan once drawn (lib/flows.js, Start 8)
const planOut = (f, says) => ({ plan: flows.planView(f), vetto_says: says });
const planSays = f => {
  const v = flows.planView(f), w = v.steps.find(s => v.waiting.includes(s.id));
  return w ? `The plan waits at ${w.label} (${w.id}): ${w.says || 'a pick'}${w.options ? ` Its options: ${w.options.join('; ')}.` : ''} Ask the person; send their answer with their own words (POST /api/v1/flows/${f.id}/answer, vetto_plan_answer). A yes to a cost is only theirs.`
    : f.status === 'draft' ? `Show the person the steps and the cost (about ${v.usd.toFixed(2)} USD${v.over ? `; ${v.over}` : ''}). It runs only when they say so (POST /api/v1/flows/${f.id}/start, vetto_plan_run); a change: vetto_plan_change in their words, or vetto_plan_edit.`
      : f.status === 'done' ? 'Every step is done. Send the person the plan\'s link.' : 'The plan is running. Send the person its link.';
};
const planOf = req => { const f = flows.get(req.params.id); if (!f) { const e = new Error('No such plan in this brand.'); e.status = 404; throw e; } return f; };
apiRouter.get('/api/v1/flows/:id', wrap((req, res) => { const f = planOf(req); ok(res, { ...planOut(f, planSays(f)), can_add: flows.addable() }); }));
apiRouter.post('/api/v1/flows/:id/edit', wrap((req, res) => {
  planOf(req);
  const b = req.body || {};
  const f = flows.edit(req.params.id, { add: b.add ?? [], remove: b.remove ?? [], params: b.params ?? {}, count: b.count });
  ok(res, planOut(f, `Tell the person what changed: the plan now has ${f.nodes.length} steps, about ${flows.planUsd(f).toFixed(2)} USD. ${planSays(f)}`));
}));
apiRouter.post('/api/v1/flows/:id/change', wrap((req, res) => {
  planOf(req);
  const b = req.body || {};
  const c = flows.changeInWords(req.params.id, b.text, { confirm: b.confirm === true, base: b.base ?? null });
  ok(res, { change: c, ...(c.applied ? { plan: flows.planView(flows.get(req.params.id)) } : {}),
    vetto_says: c.applied ? `Tell the person: ${c.line}` : `Show the person the before and after as it is: ${c.line} Apply it only on their yes in their own words: POST /api/v1/flows/${req.params.id}/change { text, confirm: true, base: "${c.base}" } (vetto_plan_change with confirm).` });
}));
apiRouter.post('/api/v1/flows/:id/start', wrap((req, res) => {
  planOf(req);
  flows.advance(req.params.id, { userId: req.member.user_id });
  const f = flows.get(req.params.id);
  ok(res, planOut(f, planSays(f)));
}));
apiRouter.post('/api/v1/flows/:id/answer', wrap((req, res) => {
  planOf(req);
  const b = req.body || {};
  const words = String(b.words || '').trim();
  // a yes, a pick or a change at a stop is the person's: never without their words (C80, the hard rules)
  if (!words && !String(b.own || '').trim()) return res.status(400).json({ ok: false, error: 'Pass the person\'s own words (words), quoted: an answer at a stop is theirs only.' });
  const f = flows.answer(req.params.id, b.node, { pick: b.pick ?? null, own: b.own || '', yes: b.yes ?? null, model: b.model || null, words },
    { userId: req.member.user_id, saidIn: saidIn(req) });
  ok(res, planOut(f, planSays(f)));
}));

// ---------------------------------------------------------------- a new brand (lib/api-keys.js)
apiRouter.get('/api/v1/questions', (req, res) => ok(res, { questions: keys.questions(),
  shown_max: SHOWN_MAX,
  note: `answers: { key: { pick: [option values], text } }. Of the questions this road asks (the first ones, then only those whose asked_only_when an answer meets), ask at most ${SHOWN_MAX}: those with the lowest rank, in this order. The rest are optional: offer them as more questions, and ask them only when the person wants to.`
    + ' Leave out what the person did not answer. The website and the accounts may also come apart, as website and accounts. Then POST /api/v1/questions/proposal with the answers: Vetto\'s goal, caps and ways of working, for the person to confirm or change before POST /api/v1/brands.' }));
// What Vetto proposes from the answers (lib/intake.js, phase 3 PR E): free, nothing saved.
apiRouter.post('/api/v1/questions/proposal', wrap((req, res) => {
  const a = cleanAnswers(req.body?.answers);
  ok(res, { answers: a, ...intake.proposal(a), market: intake.marketOf(a), category: intake.categoryOf(a),
    note: 'Show the person each value with its why. What they confirm or change goes to POST /api/v1/brands as goal, caps and way (a key of ways), with words: what they said, quoted, and said_by: "person" when the words are theirs.' });
}));
// The new brand's one next step (lib/next.js), read in the new brand: the same step its Start page shows after the
// onboarding on the platform.
apiRouter.post('/api/v1/brands', wrap(async (req, res) => {
  const r = keys.createBrand(req.member, req.body || {}, { said_in: saidIn(req) });
  const step = await withBrand(r.brand, () => brandNext());
  ok(res, { ...r, next: 'Use the new key for this brand. Then the brand scan (POST /api/v1/scan) and the test file (GET /api/v1/stages).', next_step: step });
}));

apiRouter.use('/api/v1', (req, res) => res.status(404).json({ ok: false, error: `No call ${req.method} ${req.originalUrl}.` }));
