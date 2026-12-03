// Run with the official Figma MCP's use_figma after uploading SVG pieces (fill in PAGE_ID and FRAME_IDS).
// Figma's SVG import keeps the font family but turns every weight into Regular or Bold. kit.text() writes the
// intended weight into each text layer's name (".w300"); this puts the right style back and cleans the name.
const PAGE_ID = '0:0';
const FRAME_IDS = ['0:0'];
const STYLE = { 100: ['Thin'], 200: ['ExtraLight', 'Extra Light'], 300: ['Light'], 500: ['Medium'],
  600: ['SemiBold', 'Semi Bold', 'Semibold'], 700: ['Bold'], 800: ['ExtraBold', 'Extra Bold'], 900: ['Black', 'Heavy'] };
await figma.setCurrentPageAsync(await figma.getNodeByIdAsync(PAGE_ID));
const avail = await figma.listAvailableFontsAsync();
const styles = {};
for (const f of avail) (styles[f.fontName.family] ||= new Set()).add(f.fontName.style);
const fixed = [], missing = [];
for (const fid of FRAME_IDS) {
  const frame = await figma.getNodeByIdAsync(fid);
  for (const t of frame.findAllWithCriteria({ types: ['TEXT'] })) {
    const m = t.name.match(/\.w(\d{3})$/);
    if (!m || t.fontName === figma.mixed) continue;
    const fam = t.fontName.family, want = (STYLE[+m[1]] || []).find(s => styles[fam] && styles[fam].has(s));
    if (!want) { missing.push(`${fam} ${m[1]}`); continue; }
    await figma.loadFontAsync(t.fontName);
    await figma.loadFontAsync({ family: fam, style: want });
    t.fontName = { family: fam, style: want };
    t.name = t.name.replace(/\.w\d{3}$/, '');
    fixed.push(t.id);
  }
}
return { fixed: fixed.length, fixedIds: fixed, missing: [...new Set(missing)] };
