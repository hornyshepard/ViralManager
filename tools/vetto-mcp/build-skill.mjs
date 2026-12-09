#!/usr/bin/env node
// tools/vetto-mcp/skill/SKILL.md is GENERATED from .agents/skills/vetto-tests/SKILL.md (the one source, VETTO.md §11).
//
//   node tools/vetto-mcp/build-skill.mjs           rewrite skill/SKILL.md from the source
//   node tools/vetto-mcp/build-skill.mjs --check   fail (exit 1) when skill/SKILL.md is not what the build gives
//
// skill-edits.json holds the exact edits that turn the team's skill into the one for anyone who installs the MCP
// (English, no team names, no team-only skills or tools). A `find` that no longer matches stops the build, so a change
// in the source is seen and decided, never silently skipped. Edit the source skill (or skill-edits.json), never skill/SKILL.md.
// skill/lens/SKILL.md and skill/design/SKILL.md have no source in .agents/skills and are edited in place.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.resolve(HERE, '../../.agents/skills/vetto-tests/SKILL.md');
const OUT = path.join(HERE, 'skill/SKILL.md');
const EDITS = path.join(HERE, 'skill-edits.json');

export function buildSkill() {
  let text = fs.readFileSync(SOURCE, 'utf8');
  for (const [i, e] of JSON.parse(fs.readFileSync(EDITS, 'utf8')).entries()) {
    if (e.regex) {
      const re = new RegExp(e.regex);
      if (!re.test(text)) throw new Error(`skill-edits.json #${i + 1}: the pattern no longer matches the source skill: ${e.regex.slice(0, 60)}`);
      text = text.replace(re, e.replace);
    } else {
      if (!text.includes(e.find)) throw new Error(`skill-edits.json #${i + 1}: the text no longer matches the source skill: ${e.find.slice(0, 60)}`);
      text = text.replace(e.find, () => e.replace);
    }
  }
  return text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const built = buildSkill();
    if (process.argv.includes('--check')) {
      if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== built) {
        console.error('tools/vetto-mcp/skill/SKILL.md is not what the build gives from .agents/skills/vetto-tests.\nRun: node tools/vetto-mcp/build-skill.mjs');
        process.exit(1);
      }
      console.log('tools/vetto-mcp/skill/SKILL.md matches its source');
    } else {
      fs.writeFileSync(OUT, built);
      console.log(`wrote ${path.relative(process.cwd(), OUT)}`);
    }
  } catch (err) { console.error(`build-skill: ${err.message}`); process.exit(1); }
}
