// The brand a hand-run script works on (multi-brand plan, PR1): --brand <slug>, always said, never guessed.
export function brandIdOf(conn, slug) {
  if (!slug) throw new Error('Say which brand with --brand <slug> (the slug is in its address, /b/<slug>/).');
  const b = conn.prepare('SELECT id FROM brands WHERE slug = ? AND archived_at IS NULL').get(String(slug));
  if (!b) throw new Error(`No live brand "${slug}" in this database.`);
  return b.id;
}

// For a script that runs the app's own code on the app's database: the live brand named by --brand <slug>, or an exit
// with the reason. The caller passes it to enterBrand (lib/brand-context.js) at its top level, so the rest of the run
// works for that brand.
export async function brandArg(argv = process.argv) {
  const i = argv.indexOf('--brand');
  const slug = i > 0 ? argv[i + 1] : null;
  const { brandBySlug } = await import('../lib/brand-request.js');
  const brand = slug ? brandBySlug(slug) : null;
  if (brand) return brand;
  console.error(slug ? `No live brand "${slug}".` : 'Say which brand with --brand <slug> (the slug is in its address, /b/<slug>/).');
  process.exit(1);
}

// The brand's own accounts for a one-off script: --accounts <file.json>, { "accounts": [...], "names": {handle: name} }.
// Missing or unreadable: an exit with the reason.
export async function accountsArg(argv = process.argv) {
  const i = argv.indexOf('--accounts');
  const file = i > 0 ? argv[i + 1] : null;
  if (!file) { console.error('Say where the brand\'s accounts are with --accounts <file.json>.'); process.exit(1); }
  const fs = await import('node:fs');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { console.error(`--accounts ${file}: ${e.message}`); process.exit(1); }
}
