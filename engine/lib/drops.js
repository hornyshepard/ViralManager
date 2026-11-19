// Drops (routes/drops.js): a public reservation page for merch; no money is taken, the reservations show whether
// printing is worth it. A drop came only from a sprint's concept. Since 26 Oct 2026 it can come from a campaign too (the
// campaign room's merch slot, lib/campaigns.js): its product name is the campaign line, and it is unlocked by a code
// from the brand's app, so reserving it needs the app (the campaign's KPI is downloads). Reservations keep their ?utm=.
import { db, one, all, run, token, addColumn } from './db.js';
import { B } from './brand-context.js';
import { brandCtx } from './brand-kit-store.js';

// concept_id was NOT NULL: the table is rebuilt once with the same rows (and every column added since), so a drop can
// belong to a campaign instead. Foreign keys are off during the copy, as for metric_snapshots in lib/db.js.
{
  const sql = one(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'drops'`)?.sql || '';
  const relaxed = sql.replace(/concept_id INTEGER NOT NULL/i, 'concept_id INTEGER');
  if (sql && relaxed !== sql) {
    const cols = db.prepare('PRAGMA table_info(drops)').all().map(c => c.name).join(', ');
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      db.exec(relaxed.replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`]?drops["`]?/i, 'CREATE TABLE drops_new'));
      db.exec(`INSERT INTO drops_new (${cols}) SELECT ${cols} FROM drops /* every brand */`); // the table's rebuild at start: every row
      db.exec('DROP TABLE drops');
      db.exec('ALTER TABLE drops_new RENAME TO drops');
      db.exec('COMMIT');
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }
}
addColumn('drops', 'campaign_id', 'INTEGER');
addColumn('drops', 'unlock_code', 'TEXT');   // the code from the brand's app; null: anyone may reserve

export const PRODUCTS = ['T-shirt', 'Hoodie', 'Cap', 'Tote bag', 'Poster'];
export const CODE = /^[A-Za-z0-9-]{3,24}$/;
const cleanCode = v => String(v ?? '').trim();
// A code typed on the public page matches whatever its case and spaces.
export const codeMatches = (d, typed) => !d.unlock_code || cleanCode(typed).replace(/\s+/g, '').toLowerCase() === d.unlock_code.toLowerCase();

// A drop for a campaign's merch slot. Returns its row.
export function fromCampaign(campaignId, { product, headline, sizes = 'S,M,L,XL', code = '', logo = false } = {}) {
  const line = String(headline ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!line) throw new Error('Write the line that goes on the product.');
  const c = cleanCode(code);
  if (!CODE.test(c)) throw new Error(`Type the code the ${brandCtx().core.name} app shows: 3 to 24 letters, digits or "-".`);
  const slug = token(6).toLowerCase();
  const id = Number(run('INSERT INTO drops (brand_id, concept_id, campaign_id, slug, product, headline, sizes, logo, unlock_code) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)',
    B(), Number(campaignId), slug, PRODUCTS.includes(product) ? product : PRODUCTS[0], line,
    String(sizes || 'S,M,L,XL').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8).join(',') || 'S,M,L,XL', logo ? 1 : 0, c).lastInsertRowid);
  return one('SELECT * FROM drops WHERE id = ? AND brand_id = ?', id, B());
}

export const ofCampaign = campaignId => all(`SELECT d.*, (SELECT COUNT(*) FROM reservations r WHERE r.drop_id = d.id AND r.brand_id = d.brand_id) AS n FROM drops d
  WHERE d.campaign_id = ? AND d.brand_id = ? ORDER BY d.id DESC`, Number(campaignId), B());
// Reservations by their ?utm= code ("direct" without one).
export const byUtm = dropId => all(`SELECT COALESCE(utm, 'direct') AS utm, COUNT(*) n FROM reservations WHERE drop_id = ? AND brand_id = ? GROUP BY utm ORDER BY n DESC`, Number(dropId), B());
