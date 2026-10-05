// What this machine has and lacks: tools and versions, env names set or missing (never values), data folders, Hypit,
// Chrome for carousels, Whisper, logins and secrets. The same list is on /admin/doctor. Read-only.
// Run it after copying the data from the Mac: on an empty data folder it creates an empty database, like a first start.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../lib/config.js';

const fresh = !fs.existsSync(path.join(DATA_DIR, 'engine.db'));
const { report, text } = await import('../lib/doctor.js');
const { db } = await import('../lib/db.js');
console.log(text(await report()));
if (fresh) console.log(`\nThere was no database in ${DATA_DIR}: an empty one was created. Copy the Mac's over it with the app stopped (system/DEPLOY.md).`);
db.close();
process.exit(0);
