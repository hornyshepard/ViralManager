# Detective: what the brand said about its own voice

Read `_common.md` first. Search (WebSearch, WebFetch or the web-fetch agent):
- a tone-of-voice or brand guide (`"<brand>" tone of voice`, `"<brand>" huisstijl tone`, PDFs, Notion pages);
- the agency's case study and the copywriter's portfolio (credits on LinkedIn, Behance, the agency's site, awards);
- interviews with founders and team (press, podcasts, YouTube, local news): why they talk like this, who the
  character is, the story they always tell;
- job ads for copywriters, social media or content people at the brand (LinkedIn, their careers page, Indeed): they
  often describe the voice in plain words ("eigenwijs", "met een knipoog");
- the about page, press releases, award entries, packaging photos with text.
Add to `$B/official.md` a section `## Voice` with each fact as an exact quote, link and date, then "What they say
their voice is" and "The story they always tell". Add quotes as units with `collect_text.py $B --add-json` (surface
`interview` or `about`, speaker `founder` or `brand`). Say plainly when nothing was found.
