# vetto-open: four creative skills for Claude

Four skills from the team that builds Vetto. Each skill is its own Claude Code plugin in one marketplace, so you
install only the ones you want. They are free to run, work on your own
machine and files, and never post, pay or log in anywhere for you.

| Skill | In one sentence |
|---|---|
| [`video-study`](#video-study) | Measures how a short video is edited (pace, punch-ins, grade, music, beat sync) and draws its storyboard. |
| [`reverse-brand-identity`](#reverse-brand-identity) | Turns the public material and files of a brand you work for into a brand book (look and voice), proven by a blind test. |
| [`ad-ladder`](#ad-ladder) | Plans ads and posts on a six-rung awareness ladder, so every idea gets a rung, a code and a brief. |
| [`antialgorithm`](#antialgorithm) | Stops the safe, average first pick on any creative choice left open to the AI. |

## Install

Add the marketplace once, then install the skills you want, each on its own. In Claude Code:

```
/plugin marketplace add <owner>/<repo>
/plugin install video-study@vetto-open
/plugin install reverse-brand-identity@vetto-open
/plugin install ad-ladder@vetto-open
/plugin install antialgorithm@vetto-open
```

From a shell: `claude plugin marketplace add <owner>/<repo>`, then `claude plugin install <skill>@vetto-open`. A local
copy of this folder works too: `/plugin marketplace add ./path/to/this/folder`. Without plugins, copy one skill folder,
`plugins/<skill>/skills/<skill>/`, into `~/.claude/skills/`. Each plugin's own folder has its README and licence.

## video-study

Measures how a short video is edited before you copy its style: cuts per second, punch-ins, flashes, colour grade,
palette, loudness, music tempo and beat sync, likely sound hits, with a number behind every claim and one still per
shot on a storyboard.

- **Ask it:** "Here is `reference.mp4`. How is it edited, and what would I need to copy its pace?"
- **Needs:** a video file on your disk; ffmpeg; Python 3 with numpy, scipy and Pillow.
- **Does not:** download videos from TikTok, Instagram, YouTube or any site (you bring the file); read captions or fonts
  with OCR (look at the storyboard); transcribe speech; make the remake.

## reverse-brand-identity

Reverse-engineers the identity of an existing brand you work for (your own, your employer's or a client's) from its
site, its public material and the files it gives you: fonts, colours, layouts, templates and logo, and/or its voice and
tone. Every rule has a measured value and evidence, and the book only counts when a fresh judge agent cannot tell
rebuilt pieces from the real ones.

- **Ask it:** "Make a brand book of our brand from our site and the 80 post exports in `brand-files/`: look and voice."
- **Needs:** the brand's site and files (post exports, ads, PDFs); Python 3 with numpy and Pillow; Node 18+ with
  `playwright-core`; macOS for the OCR of text in pictures. Free apart from Claude tokens (it runs 10-13 agents).
- **Does not:** scrape social networks or download other people's posts; log in to any account; copy a brand you do not
  work for; download fonts from unofficial sites; generate pictures or post anything; analyse video.

## ad-ladder

The one entry to ad and content ideas for any brand: six rungs (from "no problem yet" to "buying") over TOFU, MOFU and
BOFU, with 26 ideas, 11 formats, 11 static compositions, 6 video structures and 6 copy kits. Every idea gets a code
(`R1 · I07 · F01 · C01 · K1`) and a brief, whether it starts from a plan, a trend (trend jacking), a story with the
product inside (story placement) or your own idea. A copy check flags overlong text, AI tells and offers on the wrong
rung.

- **Ask it:** "Plan a batch of six ads for our oat-milk brand, one per rung, with hooks and briefs."
- **Needs:** Python 3 (standard library). The brand's real facts: the skill leaves a slot empty rather than invent an
  offer, a number or a claim. Optional: ffmpeg, Pillow and Whisper for the video helpers.
- **Does not:** make the ads (it writes briefs); find trends for you on social networks or download posts; include any
  real brand's ads as examples (the worked examples use three invented brands); pay for anything.

## antialgorithm

Before any creative answer (a name, a slogan, a story, a palette, a layout, an interface) it names the default most
people would give, then moves away from it with a reason taken from your project. Includes seed and move logs so its
own escapes do not turn into new habits, and a short list of the marks of default AI text.

- **Ask it:** "Name my bike-repair shop" or "Too generic, try again", or just let it trigger on open creative choices.
- **Needs:** nothing; Python 3 for the optional seed and move scripts (numpy and Pillow for the visual check).
- **Does not:** override what you asked for (ask for the plain version and you get it); touch code identifiers, bug
  fixes or texts whose form your own rules already set; invent facts to sound concrete.

## Where it comes from

These skills are built by a script from the private repository where the Vetto team keeps and uses them; this copy has
the team's names, clients, internal tools and third-party examples taken out. See `CONTRIBUTING.md`.

## Licence

MIT, see `LICENSE`, which also lists third-party credits. `plugins/antialgorithm/skills/antialgorithm` keeps its upstream MIT licence.
