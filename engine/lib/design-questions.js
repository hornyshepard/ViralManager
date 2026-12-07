// The Design MCP's question set (7 Dec 2026, system/DESIGN-MCP.md): what the engine asks a person, through their agent,
// after the agent has read a web page. Every question is answerable by tapping alone: pick from the options; a text is
// optional. The shape is onboarding's QUESTIONS (key, short, q, why, max, options, text?, exclusive?), with one change:
// options are { value, label } objects, not [value, label] pairs, because an agent reads them as JSON.
// Three questions are about the page, then six come from the brand onboarding by key (sell, payer, for, why, stage,
// goals), not copied, so their wording follows onboarding. "for" has no options there (it is a free text), so here it
// has generic audiences; the original text field stays, optional.
// checkAnswers(answers) tells whether an answers object ({ key: { pick: [values], text } }) fits these questions.
// Any question may be left out.
import { QUESTIONS } from './onboarding.js';

const opts = pairs => pairs.map(([value, label]) => ({ value, label }));
const OTHER = { label: 'In your words', placeholder: 'Anything else', max: 200, when: 'other' };

const PAGE = [
  { key: 'page_for', short: 'What the page is for', q: 'What is this page for?', why: 'A page that sells and a page that explains need different designs.', max: 1,
    options: opts([['sell', 'Sell a product'], ['signups', 'Get sign-ups'], ['book', 'Book a call or demo'], ['explain', 'Explain what we do'], ['leads', 'Collect leads'], ['other', 'Something else']]),
    text: OTHER },
  { key: 'page_action', short: 'The one action', q: 'What is the one thing a visitor should do?', why: 'The design leads the eye to one action, so we need to know which.', max: 1,
    options: opts([['buy', 'Buy'], ['signup', 'Sign up'], ['contact', 'Contact us'], ['download', 'Download the app'], ['read', 'Read more'], ['other', 'Something else']]),
    text: OTHER },
  { key: 'page_wrong', short: 'What feels wrong', q: 'What feels wrong with the page today?', why: 'We fix what bothers you first. “Not sure” is a fine answer.', max: 3,
    options: opts([['dated', 'Looks dated'], ['unclear', 'Unclear message'], ['cluttered', 'Too cluttered'], ['mobile', 'Weak on mobile'], ['trust', 'Does not build trust'], ['conversion', 'Low conversions'], ['unsure', 'Not sure']]),
    exclusive: ['unsure'], text: { label: 'In your words', placeholder: 'What else feels wrong', max: 200 } },
];

const AUDIENCE = opts([['businesses', 'Businesses'], ['young', 'Young adults'], ['parents', 'Parents'], ['professionals', 'Professionals'], ['local', 'Local customers'], ['other', 'Something else']]);

const BRAND = ['sell', 'payer', 'for', 'why', 'stage', 'goals'].map(key => {
  const q = QUESTIONS.find(x => x.key === key);
  if (!q) throw new Error(`design-questions: onboarding has no question "${key}"`);
  const { feeds, ...rest } = q;
  return { ...rest, ...(key === 'for' ? { max: 2, options: AUDIENCE } : { options: opts(q.options) }) };
});

const ALL = [...PAGE, ...BRAND];

export const designQuestions = () => structuredClone(ALL);

export function checkAnswers(answers) {
  const errors = [];
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, errors: ['answers must be an object keyed by question'] };
  for (const [key, a] of Object.entries(answers)) {
    const q = ALL.find(x => x.key === key);
    if (!q) { errors.push(`${key}: not a design question`); continue; }
    const pick = a?.pick ?? [];
    if (!Array.isArray(pick)) { errors.push(`${key}: pick must be a list`); continue; }
    const values = q.options.map(o => o.value);
    for (const v of pick) if (!values.includes(v)) errors.push(`${key}: "${v}" is not one of ${values.join(', ')}`);
    if (q.max && pick.length > q.max) errors.push(`${key}: at most ${q.max} pick${q.max === 1 ? '' : 's'}`);
    const alone = pick.find(v => (q.exclusive || []).includes(v));
    if (pick.length > 1 && alone) errors.push(`${key}: "${alone}" stands alone`);
    if (a?.text !== undefined && a.text !== null) {
      if (typeof a.text !== 'string') errors.push(`${key}: text must be words`);
      else if (q.text && a.text.length > q.text.max) errors.push(`${key}: text is at most ${q.text.max} characters`);
      else if (!q.text && a.text) errors.push(`${key}: takes no text`);
    }
  }
  return { ok: !errors.length, errors };
}
