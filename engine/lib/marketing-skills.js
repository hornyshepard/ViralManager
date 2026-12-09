// The marketing skills as text for a prompt (4 Nov 2026, PR 190): .agents/skills/aso, ad-creative and ab-testing, copied
// from coreyhaines31/marketingskills (MIT, commit 88c79f6), only where the ADC notes have gaps. The ADC notes stay the
// engine's knowledge (lib/knowledge.js); a skill is a procedure, read whole by the one job it belongs to:
//   aso         → the store page audit (lib/store-page.js)
//   ad-creative → the hook matrix (lib/hooks.js)
//   ab-testing  → no prompt: its arithmetic lives in lib/boost-tests.js, so a test plan is free and the same every time
// Each SKILL.md opens with a Vetto note (house rules beat the skill). The old shared context file .agents/product-marketing.md was removed
// (9 Dec 2026): the brand's context is read from Vetto (test file, look stage, kit), so context() is empty here.
// The image copies .agents (Dockerfile); ENGINE_SKILLS_DIR points elsewhere (tests).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

export const SKILLS_DIR = path.resolve(process.env.ENGINE_SKILLS_DIR || path.join(ROOT, '..', '.agents'));
// A file is cut here, so one long reference cannot fill a prompt.
export const FILE_MAX = 24000;
// What each job reads: the skill, then the references that answer its question.
export const PARTS = {
  aso: ['references/scoring-criteria.md', 'references/apple-specs.md'],
  'ad-creative': ['references/hook-system.md', 'references/short-form-video-specs.md'],
  'ab-testing': ['references/sample-size-guide.md'],
};

export class MissingSkill extends Error {}

const clip = s => (s.length > FILE_MAX ? `${s.slice(0, FILE_MAX)}\n[…cut]` : s);
const noFrontMatter = s => s.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
function readFile(rel) {
  const p = path.join(SKILLS_DIR, rel);
  if (!p.startsWith(SKILLS_DIR + path.sep) || !fs.existsSync(p)) return null;
  return clip(noFrontMatter(fs.readFileSync(p, 'utf8')));
}

export const has = name => Boolean(PARTS[name]) && fs.existsSync(path.join(SKILLS_DIR, 'skills', name, 'SKILL.md'));

// The skill and its references, each under its own heading. Throws when the skill is not in this copy of the app.
export function text(name) {
  if (!PARTS[name]) throw new MissingSkill(`No skill called ${name}.`);
  const main = readFile(`skills/${name}/SKILL.md`);
  if (!main) throw new MissingSkill(`The ${name} skill is not in this copy of the app (.agents/skills/${name}).`);
  const refs = PARTS[name].map(r => [r, readFile(`skills/${name}/${r}`)]).filter(([, t]) => t);
  return [`=== SKILL: ${name} ===`, main, ...refs.map(([r, t]) => `=== ${name}/${r} ===\n${t}`)].join('\n\n');
}

// The product marketing context the skills read first (empty when the file is missing: the prompt says so).
export const context = () => readFile('product-marketing.md') || '';
