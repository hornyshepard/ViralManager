// The next step of the loop, read from the data: what the person in front of the screen should do now.
// Used by Home, the sprint page and the sprint list, so the same words point to the same place everywhere.
import { one, all } from './db.js';

const count = (sql, ...args) => one(sql, ...args).n;

// For one sprint. `admin` is Dumitru (Gate 1, rules, decisions); anyone else gets the steps they can take.
export function sprintNext(s, admin = true) {
  if (!s) return admin ? { label: 'Start a sprint', why: 'A sprint tests one Core Message from the Radar.', href: '/sprints/new' }
    : { label: 'Save a video to the Radar', why: 'The next sprint starts from what the team saves.', href: '/radar?add=1' };
  if (s.status === 'closed') return { label: 'See what it taught', why: `Sprint ${s.number} is closed.`, href: '/learnings', done: true };
  const by = st => count('SELECT COUNT(*) n FROM concepts WHERE sprint_id = ? AND status = ?', s.id, st);
  const locked = count('SELECT COUNT(*) n FROM test_rules WHERE sprint_id = ? AND locked_at IS NOT NULL', s.id) > 0;
  const total = count('SELECT COUNT(*) n FROM concepts WHERE sprint_id = ?', s.id);
  const variants = count('SELECT COUNT(*) n FROM variants WHERE sprint_id = ?', s.id);
  const decided = count('SELECT COUNT(*) n FROM decisions WHERE sprint_id = ?', s.id);
  const openRound = count(`SELECT COUNT(*) n FROM panel_rounds WHERE sprint_id = ? AND status = 'open'`, s.id) > 0;

  if (!locked) return admin ? { label: 'Lock the test rules', why: 'Before any concept, decide how a winner is judged.', href: `/sprints/${s.id}#rules` }
    : { label: 'Save a video to the Radar', why: 'Dumitru is setting up this sprint.', href: '/radar?add=1' };
  if (s.concepts_status === 'pending') return { label: 'Claude is writing the concepts…', why: 'This takes about a minute.', href: `/sprints/${s.id}#concepts`, busy: true };
  if (!total) return admin ? { label: 'Generate the concepts', why: '12 ideas from the Core Message and the Radar.', href: `/sprints/${s.id}#concepts` }
    : { label: 'Save a video to the Radar', why: 'Concepts for this sprint are not written yet.', href: '/radar?add=1' };
  if (by('proposed') && admin) return { label: `Gate 1 · ${by('proposed')} waiting`, why: 'Decide which ideas sound like FeedMe.', href: '/gates' };
  if (openRound) return { label: 'Gate 2 · the panel is voting', why: admin ? 'Send the links, then wait for the votes.' : 'Cast your vote on each concept.', href: '/gates/panel' };
  if (by('brand_ok')) return admin ? { label: `Open a panel round · ${by('brand_ok')} ready`, why: 'They passed Gate 1 and wait for the panel.', href: '/gates/panel' }
    : { label: 'Gate 2 · waiting for a round', why: 'Dumitru opens the next panel round.', href: '/gates/panel' };
  const ready = all(`SELECT c.id FROM concepts c WHERE c.sprint_id = ? AND c.status = 'panel_ok' AND NOT EXISTS (SELECT 1 FROM variants v WHERE v.concept_id = c.id) ORDER BY c.id`, s.id);
  if (ready.length && !variants) return { label: `Start a test · ${ready.length} ready`, why: 'Upload the video and start a variant.', href: `/concepts/${ready[0].id}` };
  if (variants && !decided) return { label: 'Read the Lab verdict', why: `${variants} variant${variants === 1 ? '' : 's'} in test.`, href: `/sprints/${s.id}/lab` };
  if (decided) return { label: 'Close the sprint', why: 'Write what it taught about the audience.', href: `/sprints/${s.id}/lab#close` };
  return { label: 'Back to the sprint', why: 'Nothing is waiting right now.', href: `/sprints/${s.id}` };
}

// The sprint people are working on: the newest one that is not closed, else the newest.
export const currentSprint = () => one(`SELECT * FROM sprints WHERE status != 'closed' ORDER BY id DESC LIMIT 1`) || one('SELECT * FROM sprints ORDER BY id DESC LIMIT 1');
