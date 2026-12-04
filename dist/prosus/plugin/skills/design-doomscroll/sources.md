# Sources (checked 26 Nov 2026)

## Verve: verveagency.com/work
- Brand strategy and identity agency, Amsterdam and The Hague (part of United Playgrounds). About 21 of its own cases.
- New cases: `https://verveagency.com/sitemap.xml`, `/work/<slug>` with lastmod. The work page itself is in curated order.
- A case page has client, year, services, long text in sections (problem, strategy, identity, type, illustration,
  result) and a client quote. The richest "why" text of the four.
- robots.txt allows everything.
- Few new cases a month: once the backlog is read, Verve days are rare. That is fine.

## Logosystem: logosystem.co
- A curated gallery of single logos (about 1,400), run by Drice Roland. Logos, not whole systems.
- New additions: the home page carries the catalogue; records with `newRank` are the latest 60.
- A logo page `/logo/<slug>` has the name, "by" designer or studio, a "Visit original" link, a one-line description
  and facets (type, colour, industry, style, shape, mood). The "why" must come from looking at the mark; follow
  "Visit original" when the studio's own case explains more.
- **Terms: "Don't scrape or bulk-download the site." robots.txt: `ai-train=no, use=reference`.** So: one home page
  read per run and only the 2 logo pages picked. Notes are for reference, never training data, and no images kept.

## Designeer: designeer.xyz
- A hand-reviewed design catalogue by Dhruv Jaradi: collections (Inspiration, Resources, Tools, Portfolios) and
  "Finds", visual work picked from X and credited to the maker.
- New finds: `https://designeer.xyz/finds.md` (markdown, newest first, 48). Every page has a `.md` version.
  Full catalogue: `https://designeer.xyz/api/md/_catalog`.
- A find page has the creator, the original X post, types, media, colours as hex and dates. Caption only, no analysis.
- robots.txt allows AI bots; ai.txt allows summarising and asks to credit Designeer, link the page and credit the
  creator. Do that in every note.
- Many finds are product UI or AI-tool demos: pick the ones where visual design is the point.

## HorizonX: horizonx.so
- A paid asset marketplace (HorizonX Labs LLC, subscription from $24.99 a month): UI kits, components, Figma
  templates, shaders, textures, mockups, 3D, sounds, icons. Not a showcase of real client work.
- Only the "Branding" category is read: `https://horizonx.so/sitemap-products-branding.xml` (lastmod). These are
  invented brands sold as identity presentation packs. Useful for presentation craft and system layout; weak as proof
  that an idea worked for a real brand.
- Terms forbid automated scraping or bulk download of paid content. Reading public preview pages is fine.
  Never download, never subscribe without the team's yes and the price.

## Candidates to add later (not added; ask the team)
Sites that publish real brand identity work with reasoning, each to be checked for terms and a feed before adding:
Brand New (underconsideration.com/brandnew), Fonts In Use, BP&O, It's Nice That, Identity Designed.
