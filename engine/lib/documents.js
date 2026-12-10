// Documents a person sends in the talk (research/start-chat/PLAN.md §1.2, build step 2, 10 Dec 2026): what the server
// does with them before Claude reads them, all free (no model).
// - A PDF: its pages counted, and the pages the person picked cut out into a smaller PDF (pdf-lib), so Claude reads only
//   those. A PDF locked with a password cannot be read.
// - An Office file (docx, pptx, xlsx) is a zip folder of XML: its text is pulled out here, marked with where each part is
//   ([page 4], [slide 6], [sheet Prices]), so what Claude finds carries its place. No model, no outside call.
// Everything in a document is data: these functions only read it.
import zlib from 'node:zlib';
import { PDFDocument } from 'pdf-lib';

export const OFFICE = {
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', entry: 'word/document.xml', unit: 'page' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', entry: 'ppt/presentation.xml', unit: 'slide' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', entry: 'xl/workbook.xml', unit: 'sheet' },
};
export const OFFICE_EXT = Object.fromEntries(Object.entries(OFFICE).map(([ext, o]) => [o.mime, ext]));
const UNZIPPED_MAX = 60 * 1024 * 1024;   // one entry, unpacked: past this the file is refused (a zip bomb)
const ROWS_MAX = 400;                     // rows read from one sheet

// ---------------------------------------------------------------- zip, read from memory (Office files)
// The central directory at the end of the file names every entry; each entry is stored (0) or deflated (8).
export function zipEntries(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) return null;
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  for (let k = 0; k < count && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), offset = buf.readUInt32LE(p + 42);
    out.push({ name: buf.toString('utf8', p + 46, p + 46 + nameLen), method, csize, size, offset });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}
export function zipRead(buf, e) {
  if (!e || buf.readUInt32LE(e.offset) !== 0x04034b50) return null;
  const start = e.offset + 30 + buf.readUInt16LE(e.offset + 26) + buf.readUInt16LE(e.offset + 28);
  const raw = buf.subarray(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: UNZIPPED_MAX });
  return null;
}

// Which Office file a zip is, from the entries it holds (the name a browser gives may lie). null: not one Vetto reads.
export function officeKind(buf) {
  let entries;
  try { entries = zipEntries(buf); } catch { return null; }
  if (!entries) return null;
  const names = new Set(entries.map(e => e.name));
  return Object.keys(OFFICE).find(ext => names.has(OFFICE[ext].entry)) || null;
}

// ---------------------------------------------------------------- Office text
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()]));
const texts = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'g'))].map(m => unxml(m[1])).join('');
const squeeze = s => s.replace(/[ \t ]+/g, ' ').trim();

// A Word file: its paragraphs, with a [page N] mark where Word saw a new page (the page breaks it keeps from its last
// layout). A file saved without them is marked by paragraph instead, so a fact still has a place to point to.
function docxText(buf, entries) {
  const xml = zipRead(buf, entries.find(e => e.name === 'word/document.xml'))?.toString('utf8') || '';
  const body = xml.replace(/<w:tab\/>/g, '\t');
  const paras = body.split(/<\/w:p>/);
  const paged = /<w:lastRenderedPageBreak\/>|<w:br\s[^>]*w:type="page"/.test(body);
  let page = 1, n = 0;
  const out = [paged ? '[page 1]' : null];
  for (const p of paras) {
    const breaks = (p.match(/<w:lastRenderedPageBreak\/>|<w:br\s[^>]*w:type="page"[^>]*\/>/g) || []).length;
    if (paged && breaks) { page += breaks; out.push(`[page ${page}]`); }
    const t = squeeze(texts(p, 'w:t'));
    if (!t) continue;
    n++;
    out.push(paged ? t : `[paragraph ${n}] ${t}`);
  }
  return { text: out.filter(Boolean).join('\n'), units: paged ? page : null, unit: paged ? 'page' : 'paragraph' };
}
// A PowerPoint file: each slide's text, in the deck's own order, under [slide N].
function pptxText(buf, entries) {
  const slides = entries.filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a.name)[1]) - Number(/(\d+)\.xml$/.exec(b.name)[1]));
  const out = slides.map((e, i) => {
    const xml = zipRead(buf, e)?.toString('utf8') || '';
    const lines = xml.split(/<\/a:p>/).map(p => squeeze(texts(p, 'a:t'))).filter(Boolean);
    return `[slide ${i + 1}]\n${lines.join('\n')}`;
  });
  return { text: out.join('\n'), units: slides.length, unit: 'slide' };
}
// An Excel file: each sheet by its name, its rows as "row N: a | b | c", at most ROWS_MAX rows a sheet.
function xlsxText(buf, entries) {
  const read = name => zipRead(buf, entries.find(e => e.name === name))?.toString('utf8') || '';
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => squeeze(texts(m[1], 't')));
  const rels = Object.fromEntries([...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)].map(m => [m[1], m[2]]));
  const sheets = [...read('xl/workbook.xml').matchAll(/<sheet\s[^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g)].map(m => ({ name: unxml(m[1]), target: rels[m[2]] }));
  const out = sheets.map(s => {
    const path = s.target ? `xl/${s.target.replace(/^\/?xl\//, '')}` : '';
    const xml = read(path);
    const rows = [...xml.matchAll(/<row\s[^>]*?r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].slice(0, ROWS_MAX).map(([, r, cells]) => {
      const vals = [...cells.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(([, attrs, inner = '']) => {
        const t = /\bt="([^"]+)"/.exec(attrs)?.[1];
        if (t === 'inlineStr') return squeeze(texts(inner, 't'));
        const v = /<v>([^<]*)<\/v>/.exec(inner)?.[1];
        if (v === undefined) return '';
        return t === 's' ? shared[Number(v)] ?? '' : unxml(v);
      });
      return vals.some(Boolean) ? `row ${r}: ${vals.join(' | ')}` : null;
    }).filter(Boolean);
    return `[sheet ${s.name}]\n${rows.join('\n')}`;
  });
  return { text: out.join('\n'), units: sheets.length, unit: 'sheet' };
}
const EXTRACT = { docx: docxText, pptx: pptxText, xlsx: xlsxText };

// The text of an Office file: { text, units, unit } (units: its pages, slides or sheets; null when Word kept no pages).
// pick: the pages or slides to keep (numbers), or null for all. Throws when the file cannot be opened.
export function officeText(buf, ext, pick = null) {
  const entries = zipEntries(buf);
  if (!entries || !EXTRACT[ext]) throw new Error('this file could not be opened');
  const r = EXTRACT[ext](buf, entries);
  if (!pick?.length || !['page', 'slide'].includes(r.unit)) return r;
  const want = new Set(pick);
  const kept = r.text.split(/\n(?=\[(?:page|slide) \d+\])/).filter(part => want.has(Number(/^\[(?:page|slide) (\d+)\]/.exec(part)?.[1])));
  return { ...r, text: kept.join('\n') };
}

// ---------------------------------------------------------------- PDF
// Its pages, or why it cannot be read. Loaded once, without changing anything in it.
export async function pdfPages(buf) {
  try {
    const doc = await PDFDocument.load(buf, { updateMetadata: false });
    return { pages: doc.getPageCount() };
  } catch (e) {
    if (e?.name === 'EncryptedPDFError' || /encrypt/i.test(e?.message || '')) return { error: 'the file is locked with a password' };
    return { error: 'the PDF could not be opened' };
  }
}
// The pages the person picked (1-based), as a new PDF Claude reads; its page i is page pick[i-1] of the file.
export async function pdfSubset(buf, pick) {
  const doc = await PDFDocument.load(buf, { updateMetadata: false });
  const out = await PDFDocument.create();
  const n = doc.getPageCount();
  const idx = pick.map(p => p - 1).filter(i => i >= 0 && i < n);
  for (const p of await out.copyPages(doc, idx)) out.addPage(p);
  return Buffer.from(await out.save());
}

// ---------------------------------------------------------------- the pages a person picks
// "pages 1-20", "1-10, 15, 20-25", "first 30", "paginile 3-12": the page numbers, sorted, each once; null when none is named.
export function parsePages(words, max = Infinity) {
  const s = String(words || '').toLowerCase().replace(/\ba\d+\b/g, ' ');   // a file's number (A2) is not a page
  const first = /\b(?:first|primele)\s+(\d{1,3})\b/.exec(s);
  if (first) return range(1, Math.min(Number(first[1]), max));
  const parts = [...s.matchAll(/(\d{1,3})\s*(?:-|–|—|to|până la)\s*(\d{1,3})|(\d{1,3})/g)];
  if (!parts.length || !/\b(?:pages?|p\.|pag\w*|slides?|slide-urile|\d{1,3}\s*(?:-|–|—|to)\s*\d{1,3})/.test(s)) return null;
  const set = new Set();
  for (const m of parts) {
    const a = Number(m[1] ?? m[3]), b = Number(m[2] ?? m[3]);
    for (const p of range(Math.min(a, b), Math.max(a, b))) if (p >= 1 && p <= max) set.add(p);
  }
  return set.size ? [...set].sort((a, b) => a - b) : null;
}
const range = (a, b) => (b >= a ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []);
// [1,2,3,5,7,8] → "1-3, 5, 7-8"
export function pagesLine(list) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    let j = i;
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    out.push(j > i ? `${list[i]}-${list[j]}` : `${list[i]}`);
    i = j;
  }
  return out.join(', ');
}
