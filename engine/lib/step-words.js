// The words of the step log (lib/steps.js), apart from the database so tools/parity.mjs can read them without the engine.
// One plain sentence per step, from a fixed table (never written by a model: exact and free). The key is the method and
// the route pattern; a step that is not in the table says which part of the app it touched.
const SAY = {
  'GET /api/v1/brand': 'Read who you are in this brand and its money',
  'POST /team/:id/approver': 'Changed who approves money in the brand',
  'POST /stage/spend/standing': 'Set the daily sum for automatic paid work',
  'GET /api/v1/links': 'Read the tracked links and their taps',
  'POST /api/v1/links': 'Made a tracked link',
  'GET /api/v1/outreach': 'Read the outreach lists',
  'GET /api/v1/outreach/:id': 'Read an outreach list',
  'POST /api/v1/outreach': 'Made an outreach list',
  'POST /api/v1/outreach/:id': 'Changed an outreach list',
  'POST /api/v1/outreach/:id/people': 'Added people to an outreach list',
  'POST /api/v1/outreach/people/:id': 'Marked where someone on an outreach list stands',
  'GET /api/v1/report': 'Read the monthly report',
  'GET /api/v1/strategies': 'Read the strategy ideas for the goals',
  'POST /api/v1/strategies/propose': 'Asked Vetto for strategy ideas (paid)',
  'POST /api/v1/strategies/ideas': 'Added a strategy idea of the team',
  'POST /api/v1/strategies/ideas/:id/decide': 'Picked or vetoed a strategy idea',
  'GET /api/v1/coverage': 'Read the coverage list',
  'POST /api/v1/coverage': 'Added a link to the coverage list',
  'POST /api/v1/coverage/settings': 'Changed what coverage searches',
  'POST /api/v1/coverage/collect': 'Collected coverage',
  'POST /api/v1/coverage/items/:id': 'Checked a coverage item',
  'GET /api/v1/coverage/score': 'Read the pull-through of the key messages',
  'POST /api/v1/coverage/score': 'Scored the coverage against the key messages (paid)',
  'POST /api/v1/coverage/scores/:id': 'Checked a pull-through verdict',
  'GET /api/v1/experiments': 'Read the experiments and their numbers',
  'POST /api/v1/experiments': 'Started an experiment',
  'POST /api/v1/experiments/:id': 'Changed an experiment',
  'POST /api/v1/experiments/:id/arms': 'Added an arm to an experiment',
  'POST /api/v1/arms/:id/stop': 'Stopped an arm',
  'POST /api/v1/days': 'Saved a day of numbers',
  'GET /api/v1/stages': 'Read the test file',
  'GET /api/v1/stages/:stage/method': 'Read Vetto\'s method for a stage',
  'GET /api/v1/stages/:stage': 'Read a stage',
  'POST /api/v1/stages/:stage': 'Saved a new version of a stage',
  'POST /api/v1/stages/:stage/decide': 'Recorded a yes or a veto on a stage',
  'POST /api/v1/stages/:stage/recommend': 'Asked Vetto to write a stage',
  'GET /api/v1/insights': 'Read what Vetto sees in its data',
  'GET /api/v1/almanac': 'Read the brand\'s almanac',
  'GET /api/v1/spend': 'Read this month\'s spend against the cap',
  'POST /api/v1/spend/check': 'Checked whether the cap allows a paid call',
  'GET /api/v1/route': 'Asked which model a task takes, and its price',
  'GET /api/v1/bakeoffs': 'Read the bake-offs of models',
  'POST /api/v1/bakeoffs/estimate': 'Priced a bake-off of models',
  'POST /api/v1/bakeoffs': 'Recorded a bake-off of models',
  'POST /api/v1/bakeoffs/:id/decide': 'Picked the winner of a bake-off',
  'POST /api/v1/costs': 'Recorded a cost paid outside Vetto',
  'POST /api/v1/generate': 'Priced or started a picture or a clip, paid by Vetto',
  'GET /api/v1/generate': 'Read the pictures and clips Vetto made',
  'GET /api/v1/generate/:id': 'Read a picture or clip job',
  'GET /api/v1/generate/:id/files/:n': 'Downloaded a picture or clip Vetto made',
  'POST /api/v1/scan': 'Started a brand scan',
  'GET /api/v1/scan': 'Read the latest brand scan',
  'GET /api/v1/scan/:id': 'Read a brand scan',
  'POST /api/v1/scan/:id/mark': 'Marked something the scan found',
  'POST /api/v1/scan/:id/update': 'Updated a brand scan',
  'GET /api/v1/lens': 'Read what Lens has',
  'GET /api/v1/lens/trends': 'Read the rising videos',
  'GET /api/v1/lens/saves': 'Read the saves',
  'GET /api/v1/lens/saves/:id': 'Read one save',
  'GET /api/v1/lens/patterns': 'Read the patterns in the saves',
  'GET /api/v1/lens/tensions': 'Read the audience\'s tensions',
  'GET /api/v1/lens/accounts': 'Read the accounts the saves come from',
  'GET /api/v1/lens/accounts/:key': 'Read one account',
  'GET /api/v1/lens/ads': 'Read the winning ads',
  'GET /api/v1/lens/suggest': 'Read what Lens suggests watching',
  'POST /api/v1/lens/watch': 'Changed what Lens watches',
  'POST /api/v1/lens/scan': 'Asked Lens for a scan',
  'GET /api/v1/questions': 'Read the onboarding questions',
  'POST /api/v1/questions/proposal': 'Read what Vetto proposes for a new brand',
  'POST /api/v1/brands': 'Made a new brand',
  'GET /api/v1/steps': 'Read what Vetto did',
  'GET /api/v1/decisions': 'Read the decision log',
  'GET /api/v1/pieces': 'Read the pieces and their states',
  'GET /api/v1/pieces/:id': 'Read one piece and its states',
  'POST /api/v1/pieces': 'Saved a new piece in a batch',
  'POST /api/v1/pieces/:id/state': 'Moved a piece to a new state',
  'POST /api/v1/pieces/:id/files': 'Added links to a piece\'s files',
  'POST /api/v1/pieces/:id/costs': 'Recorded what a piece cost',
  'POST /api/v1/pieces/:id/post': 'Recorded a post of a piece',
  'GET /api/v1/batches': 'Read the batches and the goal each is for',
  'POST /api/v1/batches/:id': 'Moved a batch to another goal',
  'GET /api/v1/pieces/:id/measure': 'Read a piece\'s numbers at each checkpoint',
  'GET /api/v1/pieces/:id/brief': 'Read a piece\'s brief and what it still needs',
  'POST /api/v1/pieces/:id/brief': 'Wrote a piece\'s brief',
  'POST /api/v1/pieces/:id/check': 'Checked a piece\'s Figma frame',
  'GET /api/v1/figma/reader': 'Read the code that reads a Figma frame',
  'POST /api/v1/briefs': 'Started the brief of an AI avatar',
  'GET /api/v1/briefs/:id': 'Read a brief and what it still needs',
  'POST /api/v1/briefs/:id': 'Wrote a brief',
  'GET /api/v1/references': 'Looked at references to pick from',
  'GET /api/v1/references/picks': 'Read the references picked',
  'POST /api/v1/references/picks': 'Kept a reference the person picked',
  'GET /api/v1/taste': 'Looked at where the taste game is',
  'POST /api/v1/taste/start': 'Started a taste game',
  'POST /api/v1/taste/pick': 'Kept the person\'s pick in the taste game',
  // phase 5: the goal, its number, the checkpoints of a post, the talk before a plan
  'GET /api/v1/goals': 'Read the goals and where each stands',
  'GET /api/v1/goals/:id': 'Read a goal: its number, the decisions and the next step',
  'GET /api/v1/goal/number': 'Read the goal\'s number of a day',
  'POST /api/v1/goal/number': 'Typed the goal\'s number of a day',
  'POST /api/v1/decisions/confirm': 'Recorded a yes to the goal, caps or way',
  'GET /api/v1/checkpoints': 'Read the checkpoints that are due',
  'POST /api/v1/checkpoints': 'Entered a post\'s numbers at a checkpoint',
  'POST /api/v1/talks': 'Talked a request through with Vetto',
  'GET /api/v1/talks/:id': 'Read a talk',
  'POST /api/v1/talks/:id/pick': 'Picked a way, and Vetto drew its plan',
  'POST /api/v1/attachments': 'Sent a picture to a talk',
  'GET /api/v1/talks/:id/attachments': 'Read what was sent in a talk',
  'POST /api/v1/talks/:id/attachments/:ref/remove': 'Took out a file sent in a talk',
  'POST /api/v1/talks/:id/attachments/:ref/keep': 'Kept what was read from a file sent in a talk',
  'POST /api/v1/talks/:id/attachments/:ref/read': 'Read a post sent in a talk, after a yes to its cost',
  // a plan once drawn, from the chat (Start 8): the same words as on Start
  'GET /api/v1/flows/:id': 'Read a plan',
  'POST /api/v1/flows/:id/edit': 'Changed a plan',
  'POST /api/v1/flows/:id/change': 'Changed a plan in words',
  'POST /api/v1/flows/:id/start': 'Started a flow',
  'POST /api/v1/flows/:id/answer': 'Answered a step of a plan',
  // Vetto Design
  'GET /api/v1/design/questions': 'Read the design questions',
  'POST /api/v1/design/review': 'Asked Vetto to review a page\'s design',
  'POST /api/v1/design/plan': 'Asked Vetto for a design plan',
  'POST /api/v1/design/check': 'Checked a design mock against its plan',
  // before any key
  'POST /api/v1/signup/code': 'Asked for a sign-up code',
  'POST /api/v1/signup/verify': 'Signed up with a code',
  'GET /api/v1/mcp/:file': 'Downloaded a file of the Vetto MCP',
};
// The app's own forms that do the same as an API call (and so as an MCP tool): one action reads the same from either face,
// and tools/parity.mjs reads this list to say which app actions Claude can do too. Add a pair only when both do the same.
export const TWINS = {
  'POST /core/test/:stage/decide': 'POST /api/v1/stages/:stage/decide',
  'POST /core/scan': 'POST /api/v1/scan',
  'POST /core/taste/start': 'POST /api/v1/taste/start',
  'POST /core/taste/pick': 'POST /api/v1/taste/pick',
  'POST /core/scan/:id/mark': 'POST /api/v1/scan/:id/mark',
  'POST /core/scan/:id/update': 'POST /api/v1/scan/:id/update',
  'POST /links': 'POST /api/v1/links',
  'POST /outreach': 'POST /api/v1/outreach',
  'POST /outreach/:id': 'POST /api/v1/outreach/:id',
  'POST /outreach/:id/people': 'POST /api/v1/outreach/:id/people',
  'POST /outreach/people/:id': 'POST /api/v1/outreach/people/:id',
  'POST /core/test/strategies/propose': 'POST /api/v1/strategies/propose',
  'POST /core/test/strategies/ideas': 'POST /api/v1/strategies/ideas',
  'POST /core/test/strategies/ideas/:id/decide': 'POST /api/v1/strategies/ideas/:id/decide',
  'POST /coverage': 'POST /api/v1/coverage',
  'POST /coverage/settings': 'POST /api/v1/coverage/settings',
  'POST /coverage/collect': 'POST /api/v1/coverage/collect',
  'POST /coverage/items/:id': 'POST /api/v1/coverage/items/:id',
  'POST /coverage/score': 'POST /api/v1/coverage/score',
  'POST /coverage/scores/:id': 'POST /api/v1/coverage/scores/:id',
  'POST /experiments': 'POST /api/v1/experiments',
  'POST /experiments/:id': 'POST /api/v1/experiments/:id',
  'POST /experiments/:id/arms': 'POST /api/v1/experiments/:id/arms',
  'POST /experiments/arms/:id/stop': 'POST /api/v1/arms/:id/stop',
  'POST /experiments/days': 'POST /api/v1/days',
  'POST /onboarding/new-brand': 'POST /api/v1/brands',
  'POST /onboarding/proposal': 'POST /api/v1/questions/proposal',
  'POST /radar/trends/terms': 'POST /api/v1/lens/watch',
  'POST /radar/trends/scan': 'POST /api/v1/lens/scan',
  // phases 4 and 5: a post's numbers at a checkpoint, a post of a piece, the talk before a plan
  // the goal's number typed on the goal's page (/downloads: "Downloads" for a downloads goal, the goal's own name for the other
  // brands) is the same action as POST /api/v1/goal/number; it is the one place in the app to type it (M11, 9 Dec 2026)
  'POST /downloads': 'POST /api/v1/goal/number',
  'POST /to-post/checkpoints': 'POST /api/v1/checkpoints',
  'POST /to-post/:id/posted': 'POST /api/v1/pieces/:id/post',
  // a piece approved or sent back by a person on the batch board (8 Dec 2026)
  'POST /batches/api/piece/:uid/state': 'POST /api/v1/pieces/:id/state',
  'POST /flows/talk/:id/say': 'POST /api/v1/talks',
  'POST /flows/talk/:id/pick': 'POST /api/v1/talks/:id/pick',
  'POST /flows/talk/:id/attachments/:ref/remove': 'POST /api/v1/talks/:id/attachments/:ref/remove',
  'POST /flows/talk/:id/attachments/:ref/keep': 'POST /api/v1/talks/:id/attachments/:ref/keep',
  'POST /flows/talk/:id/attachments/:ref/read': 'POST /api/v1/talks/:id/attachments/:ref/read',
  // a plan seen, changed, run and answered on Start or from Claude (Start 8, PLAN.md 3.6): the canvas saves the whole graph,
  // the API changes it by parts; both go through checkPlan
  'POST /flows/api/:id/save': 'POST /api/v1/flows/:id/edit',
  'POST /flows/api/:id/change': 'POST /api/v1/flows/:id/change',
  'POST /flows/api/:id/start': 'POST /api/v1/flows/:id/start',
  'POST /flows/api/:id/answer': 'POST /api/v1/flows/:id/answer',
};
for (const [app, api] of Object.entries(TWINS)) SAY[app] = SAY[api];
// Whether a step has its own sentence in the table (test/step-words.test.js: every API route has one).
export const hasWords = (method, action) => Object.hasOwn(SAY, `${method} ${action}`);
Object.assign(SAY, {
  'POST /brand': 'Changed the brand brain',
  'POST /flows/chat': 'Wrote in a flow\'s chat',
  'POST /flows/new': 'Started a flow',
  'POST /stage/spend': 'Changed the spend',
  'POST /campaigns/:id/steps/:step/approve': 'Approved a campaign step',
  'POST /campaigns/:id/steps/:step/edit': 'Edited a campaign step',
  'POST /radar/:id/chat/:mid/save': 'Kept a chat answer on a save',
  'POST /to-post/tonight': 'Saved tonight\'s numbers',
  'POST /signal/numbers.json': 'Saved tonight\'s numbers of the accounts',
  'POST /productions/:id/song': 'Picked the song of a production',
  'POST /api/radar': 'Saved a video to Radar from the phone',
  'POST /api/footage': 'Sent footage from the phone',
  'POST /api/clean': 'Cleaned a video from the phone',
});
// Any other app action: what it did (the route's last word) to what (its first part), never the raw path.
const THING = {
  productions: 'a production', batches: 'a batch', batch: 'the batch', campaigns: 'a campaign', radar: 'a save', ideas: 'an idea',
  experiments: 'an experiment', links: 'a link', footage: 'footage', concepts: 'a concept', sprints: 'a sprint', variants: 'a variant',
  units: 'a content unit', 'to-post': 'a post', characters: 'a character swap', flows: 'a flow', brand: 'the brand brain',
  library: 'the ads library', studio: 'the studio', downloads: 'the downloads', drops: 'a drop', gates: 'a gate', publications: 'a publication',
  'skill-tests': 'a skill test', statics: 'a static', design: 'the design', paid: 'paid ads', stage: 'the stage', today: 'today\'s plan',
  onboarding: 'the onboarding', account: 'your account', 'account-plans': 'an account plan', connect: 'a connection', taste: 'a taste note',
  learning: 'a learning', admin: 'the team', login: 'the sign-in', logout: 'the sign-out', p: 'a shared vote', r16: 'a page layout', lines: 'a campaign line', signal: 'the numbers', tiktok: 'TikTok', core: 'the core',
};
const VERB = {
  delete: 'Removed', remove: 'Removed', archive: 'Archived', restore: 'Restored', undo: 'Undid a change on', decide: 'Decided on',
  approve: 'Approved', reject: 'Rejected', generate: 'Generated', upload: 'Uploaded', save: 'Saved', edit: 'Edited', new: 'Made',
  add: 'Added to', close: 'Closed', mark: 'Marked', stop: 'Stopped', pick: 'Picked for', choose: 'Chose for', iterate: 'Iterated on',
  again: 'Remade', redo: 'Redid part of', make: 'Made something from', produce: 'Produced', publish: 'Published', send: 'Sent',
  start: 'Started', reset: 'Reset', answer: 'Answered in', rules: 'Changed the rules of', copy: 'Copied', pull: 'Pulled numbers for',
  status: 'Changed the status of', name: 'Renamed', kill: 'Dropped a route in', revive: 'Brought back a route in', skip: 'Skipped a slot in',
  unskip: 'Brought back a slot in', propose: 'Proposed a step in', reopen: 'Reopened', analyze: 'Analysed', chat: 'Wrote in the chat of',
  vote: 'Voted on', posted: 'Marked as posted', numbers: 'Saved numbers for', link: 'Linked', lock: 'Locked', launch: 'Launched',
  pause: 'Paused', on: 'Turned on', toggle: 'Switched', import: 'Imported into', pin: 'Pinned', unpin: 'Unpinned', script: 'Wrote the script of',
};
const ENDED = { refused: 'refused', stopped: 'stopped', failed: 'failed', cut: 'cut off', running: 'still running' };
const words = p => p.replace(/^\/(api\/v1\/)?/, '').replace(/\/:\w+/g, '').split('/').filter(Boolean).join(' › ').replace(/[-_]/g, ' ');
function plain(method, action) {
  if (method === 'GET') return `Read ${words(action) || 'the app'}`;
  const parts = action.replace(/^\/api\/v1\//, '/').split('/').filter(p => p && !p.startsWith(':') && !p.startsWith('$'));
  const thing = THING[parts[0]];
  const last = parts.length > 1 ? parts[parts.length - 1] : null;
  if (thing && last && VERB[last]) return `${VERB[last]} ${thing}`;
  if (thing) return `${method === 'DELETE' ? 'Removed' : 'Changed'} ${thing}${parts.length > 1 ? ` (${parts.slice(1).join(' ').replace(/[-_]/g, ' ')})` : ''}`;
  return `${method === 'DELETE' ? 'Removed something in' : 'Changed'} ${words(action) || 'the app'}`;
}
export function say(s) {
  const base = SAY[`${s.method} ${s.action}`] || plain(s.method, s.action);
  const saved = (s.writes || []).filter(w => w.id).length;
  const bits = [base];
  if (s.status === 'done' && saved && s.method !== 'GET') bits.push(`${saved} ${saved === 1 ? 'thing' : 'things'} saved`);
  if (s.cost_usd) bits.push(`$${s.cost_usd < 0.01 ? s.cost_usd.toFixed(4) : s.cost_usd.toFixed(2)}`);
  if (s.status !== 'done') bits.push(`${ENDED[s.status] || s.status}${s.stop ? `: ${s.stop}` : ''}`);
  return bits.join(' · ');
}

