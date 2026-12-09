// Builds queries.json for the knowledge-base eval (research/evals/kb-eval/run.js): 25 real tasks from the generation log, plus the
// campaign room's steps written by hand. Run once against a read-only COPY of the live database, never the live file:
//   sqlite3 "file:<main>/engine/data/engine.db?mode=ro" ".backup /tmp/kb-eval-copy.db"
//   node research/evals/kb-eval/build-queries.js /tmp/kb-eval-copy.db
// A real task keeps only what is specific to it (the save's format, why it holds attention, the adaptation, the hook,
// the team's last message), the way callers build the query for kb.inspiration(); the rulebook and playbook are the
// same in every prompt, so they are left out.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// One generation per distinct task (the log repeats a save when the team asked again). Purpose = the slots the caller
// uses: scripts and variants 'script', adaptation plans and remixes 'adaptations', lines 'lines', ads 'ads'.
const PICKS = [
  [1, 'script'], [18, 'script'], [19, 'script'], [22, 'script'], [23, 'script'], [25, 'script'], [29, 'script'],
  [56, 'script'], [59, 'script'], [61, 'script'], [51, 'script'],
  [31, 'adaptations'], [34, 'adaptations'], [43, 'adaptations'], [62, 'adaptations'], [76, 'adaptations'], [81, 'adaptations'],
  [85, 'adaptations'],
  [98, 'adaptations'], [100, 'adaptations'], [102, 'adaptations'], [104, 'adaptations'], [106, 'adaptations'],
  [4, 'lines'], [53, 'ads'],
];

const KEYS = /^-?\s*(Format|Why it holds attention|What happens|The adaptation|The adaptation it was made from|Hook \(on-screen text\)|Its hook|Angle|Mechanism|Core Message|Hypothesis|Angles|Strategy|Copy|Curator's note|Why it is "about us" \(curator's note\)|Its anchor[^:]*|The voucher of each variant[^:]*):\s*/;
const START = ['A TikTok video saved by', 'THE SAVED VIDEO', 'THE TREND', 'THE CONTENT UNIT', '\nSprint ', '\n- Format: '];

export function compact(task, prompt) {
  const p = prompt;
  const from = Math.min(...START.map(s => p.indexOf(s)).filter(i => i >= 0));
  const region = Number.isFinite(from) ? p.slice(from) : p;
  const lines = [];
  for (const l of region.split('\n')) {
    const t = l.trim();
    if (/^\[[A-Z]{3}-\d{3}\]/.test(t) || /:\s*-?\s*$/.test(t) || /Vetto proposes/.test(t)) continue;
    if (KEYS.test(t)) lines.push(t.replace(/^-\s*/, '').slice(0, 300));
  }
  const chat = region.split("THE TEAM'S CHAT")[1];
  const asks = chat ? chat.split('\n').filter(l => /^\[(Dumitru|Alina)\]/.test(l)) : [];
  // The team's request leads: it is what the task is about.
  if (asks.length) lines.unshift(`Team asks: ${asks.at(-1).replace(/^\[\w+\]\s*/, '').slice(0, 500)}`);
  const audience = region.split('THE AUDIENCE\n')[1];
  if (audience) lines.push(`Audience: ${audience.split('\n').slice(0, 2).join(' ').slice(0, 200)}`);
  if (task === 'remix') lines.unshift('Write three remixes of this trend for FeedMe: one on the brand\'s own angle, one with an odd far-away reference, one from the audience.');
  return [...new Set(lines)].join('\n').slice(0, 1800);
}

// The campaign room (designed on 20 Oct 2026): campaigns are built from content that already performed, step by step
// along MAP-001. One query per step, in English, as the room will ask; the last two are the audit's own examples.
export const STEPS = [
  ['business_problem', 'Campaign room, business problem. FeedMe (feedmeplzthanks) is a new food-delivery app in the Netherlands with swipe-to-choose and group ordering. Goal: 1,500 app downloads by 31 October. Our organic TikToks get views but few downloads, and the sign-up voucher (5, 10 or 15 EUR) is rarely used. Turn this into the business problem the campaign must solve: who has to do what differently, what stops them, and what we know versus what we are guessing.'],
  ['insight', 'Campaign room, people and insight. Our best posts are memes about group chats that never decide what to eat ("when the group chat finally agrees on food") and a chart joke where "you finding out about the FeedMe app" outranks getting married. The audience is students and young workers in Amsterdam who order with friends or flatmates. Find the human truth behind why these posts are shared and write it as an insight the brief can use.'],
  ['positioning', 'Campaign room, target and positioning. Write FeedMe\'s positioning for the campaign: who exactly we target (students and young professionals who order together in Amsterdam), the frame of reference (Thuisbezorgd, Uber Eats), the one point of difference (choosing together is fun: swipe and group order) and the proof. Set the communication objective too: awareness or trial (a download and a first order with the voucher).'],
  ['creative_brief', 'Campaign room, creative brief. Write a one-page creative brief for a FeedMe campaign built from the winning group-chat meme posts: the problem, the target, the single-minded proposition, the reason to believe, the tone (lowercase meme voice), the mandatories (the voucher, the name play "feedmeplzthanks") and what we want people to do. Check it against the usual brief mistakes.'],
  ['big_idea', 'Campaign room, the idea. Generate campaign ideas that can run across TikTok, Instagram, ads, posters and an event, starting from the content that already works: "the group chat never decides" and "choosing takes longer than the food". We need one big idea that a 20-second TikTok, a billboard and a street activation can all carry.'],
  ['idea_evaluation', 'Campaign room, evaluate the ideas. We have three campaign ideas for FeedMe: 1) "Group Chat Court", where people take their friends to court for saying "anything is fine"; 2) "Swipe Night", a weekly live swipe session where the city picks dinner; 3) "Decision Insurance", FeedMe pays the delivery if the group still cannot decide. Score and compare them: which one serves the strategy, stands out, is clearly FeedMe, and is ready to produce?'],
  ['channel_plan', 'Campaign room, channels and media. Plan the channels for a three-week FeedMe campaign on a small budget: organic TikTok and Instagram on five accounts, a few paid TikTok and Meta ads that boost the winning posts, creators, campus posters and one event. Which touchpoints are paid, owned and earned, in which order along the customer journey, and how much frequency each one needs.'],
  ['paid_ads', 'Campaign room, paid ads. Turn our two best organic TikToks (the life-event chart meme and the "haters mad i decided dinner in one swipe" walk) into paid ads on TikTok and Meta: hooks for the first two seconds, the offer (a 5 EUR voucher on sign-up), the call to action to download, targeting students in Amsterdam, and how to test variants and stop the losers fast.'],
  ['banners_ooh', 'Campaign room, banners and outdoor. Write and lay out a poster for Amsterdam bike racks and university campuses, plus a set of display banners, adapting the "group chat never decides" idea: one short headline, the app name, the voucher and a QR code. Someone cycling past must get it in two seconds.'],
  ['merch', 'Campaign room, merch. Design a merch drop for feedmeplzthanks (tote bags, tees, caps) that people actually want to wear, tied to the campaign joke, and that pushes app downloads. What makes brand merch desirable instead of a giveaway, and how do the slogan and the visual identity carry onto a product?'],
  ['event_activation', 'Campaign room, event and activation. Plan a one-evening street activation in Amsterdam for FeedMe: a "decide for you" booth where groups who cannot choose dinner swipe together and get it delivered on the spot. Make it something people take part in, film and share, and connect it to downloads with the voucher.'],
  ['creators_ugc', 'Campaign room, creators and UGC. Brief ten micro-creators (students in Amsterdam, 5k to 50k followers) to make their own version of the group-chat-cannot-decide trend with FeedMe, plus a hashtag challenge for users. How to pick the creators, what to fix in the brief and what to leave free, how to disclose the paid partnership, and how to judge their posts beyond likes.'],
  ['measurement', 'Campaign room, measurement. How do we know whether the FeedMe campaign worked: which numbers matter (downloads, voucher redemptions, share rate, saves), how to attribute downloads to TikTok, ads, posters and the event, how to set up a test against a control, and what to report to the team every three days.'],
  ['big_idea', 'campaign idea for a group food ordering app, students hungry'],
  ['merch', 'merch drop with a uniform code unlocked in the app: the tee is only for users who order with a group in FeedMe'],
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.log('Usage: node research/evals/kb-eval/build-queries.js <copy of engine.db>'); process.exit(1); }
  const db = new DatabaseSync(file, { readOnly: true });
  const queries = PICKS.map(([id, purpose]) => {
    const g = db.prepare('SELECT id, task, prompt, created_at FROM generations /* every brand */ WHERE id = ?').get(id);
    if (!g) throw new Error(`No generation #${id} in ${file}`);
    return { id: `g${g.id}`, kind: 'task', task: g.task, purpose, source: `generations #${g.id}, ${g.created_at}`, text: compact(g.task, g.prompt) };
  });
  STEPS.forEach(([step, text], i) => queries.push({ id: `s${String(i + 1).padStart(2, '0')}-${step}`, kind: 'step', task: 'campaign', step, text }));
  fs.writeFileSync(path.join(HERE, 'queries.json'), `${JSON.stringify(queries, null, 1)}\n`);
  console.log(`${queries.length} queries: ${PICKS.length} real tasks, ${STEPS.length} campaign steps -> research/evals/kb-eval/queries.json`);
}
