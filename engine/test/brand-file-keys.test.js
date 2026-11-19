// The one module that builds brand file paths (lib/brand-files.js, PR3 "files in R2", D2 and 4.8 of the multi-brand
// plan): keys are brands/<id>/<kind>/<name>, a name with a path in it is refused, and another brand's prefix is never
// reached. The unit tests of 7.4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { BRANDS_DIR, BrandFileError, LEGACY_UPLOAD_DIR, brandFile, brandFileForRead, keyOf, owns, uploadDir } = await import('../lib/brand-files.js');
const { withBrand, runWithoutBrand, NoBrand } = await import('../lib/brand-context.js');

test('keyOf builds brands/<id>/<kind>/<name>', () => {
  assert.equal(keyOf('uploads', 'a.jpg', 7), 'brands/7/uploads/a.jpg');
  assert.throws(() => keyOf('uploads', '../a.jpg', 7), BrandFileError);
});

test('brandFile refuses traversal and paths', () => {
  for (const n of ['../1/uploads/a.jpg', '..', '.', 'a/b.jpg', 'a\\b.jpg', '/etc/passwd', 'a\0.jpg', ''])
    assert.throws(() => brandFile('uploads', n, 2), BrandFileError, JSON.stringify(n));
  assert.equal(new BrandFileError('x').status, 404);
});

test('brandFile refuses an unknown kind and a bad id', () => {
  assert.throws(() => brandFile('db', 'x', 2), BrandFileError);
  assert.throws(() => brandFile('uploads', 'x', 0), BrandFileError);
  assert.throws(() => brandFile('uploads', 'x', '1'), BrandFileError);
  assert.equal(brandFile('uploads', 'x.jpg', 2), path.join(BRANDS_DIR, '2', 'uploads', 'x.jpg'));
});

test("owns refuses another brand's prefix and a sibling with a longer id", () => {
  assert.equal(owns(path.join(BRANDS_DIR, '1', 'uploads', 'a'), 2), false);
  assert.equal(owns(path.join(BRANDS_DIR, '12', 'x'), 1), false);
  assert.equal(owns(path.join(BRANDS_DIR, '1', 'uploads', 'a'), 1), true);
  assert.equal(owns(path.join(BRANDS_DIR, '1', '..', '2', 'a'), 1), false);
});

test('uploadDir follows the brand context', () => {
  const dir = withBrand({ id: 2, slug: 'two', name: 'Two' }, () => uploadDir());
  assert.ok(dir.endsWith(path.join('brands', '2', 'uploads')), dir);
  assert.ok(fs.statSync(dir).isDirectory());
  assert.throws(() => runWithoutBrand(() => uploadDir()), NoBrand);
});

test('brandFileForRead falls back to the legacy folder for brand 1 only', () => {
  fs.mkdirSync(LEGACY_UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(LEGACY_UPLOAD_DIR, 'old.jpg'), 'x');
  assert.equal(brandFileForRead('uploads', 'old.jpg', 1), path.join(LEGACY_UPLOAD_DIR, 'old.jpg'));
  assert.equal(brandFileForRead('uploads', 'old.jpg', 2), path.join(BRANDS_DIR, '2', 'uploads', 'old.jpg'));
  // Once the brand copy exists, it wins.
  fs.writeFileSync(brandFile('uploads', 'old.jpg', 1), 'y');
  assert.equal(brandFileForRead('uploads', 'old.jpg', 1), path.join(BRANDS_DIR, '1', 'uploads', 'old.jpg'));
  assert.throws(() => brandFileForRead('uploads', '../old.jpg', 1), BrandFileError);
});

// 4.8 "Only one helper may build keys": the runtime code reaches a brand's file only through lib/brand-files.js.
// The migration script is the one other file that names the old shared folder.
test('no runtime file builds a brand path by hand', () => {
  const engine = path.join(import.meta.dirname, '..');
  const allowed = new Set(['lib/brand-files.js', 'scripts/brand-files-migrate.js']);
  const files = ['server.js'];
  for (const d of ['lib', 'routes', 'scripts']) {
    for (const f of fs.readdirSync(path.join(engine, d), { recursive: true })) if (/\.(m?js)$/.test(f)) files.push(path.join(d, f).split(path.sep).join('/'));
  }
  const bad = /UPLOAD_DIR|data\/uploads|DATA_DIR,\s*['"](uploads|brands)['"]/;
  const found = [];
  for (const f of files.filter(f => !allowed.has(f))) {
    fs.readFileSync(path.join(engine, f), 'utf8').split('\n').forEach((line, i) => { if (bad.test(line)) found.push(`${f}:${i + 1}: ${line.trim()}`); });
  }
  assert.ok(files.length > 100, `${files.length} files scanned`);
  assert.deepEqual(found, []);
});
