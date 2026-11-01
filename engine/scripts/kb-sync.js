// Pulls the knowledge base from GitHub now and re-indexes it (the app also does this every 6 hours).
// Run from the engine folder: npm run kb:sync
import * as kb from '../lib/knowledge.js';

try {
  const r = await kb.sync();
  const st = kb.status();
  console.log(`Knowledge base ${st.repo} at ${r.commit}: ${st.counts.zettel || 0} notes, ${st.counts.source || 0} books${st.counts.map ? `, ${st.counts.map} maps` : ''}.`);
  if (st.error) console.log(st.error);
  console.log('A running app uses the new notes right away (they are read from the database at each request).');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
