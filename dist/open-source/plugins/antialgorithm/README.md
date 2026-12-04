# antialgorithm

Stops the safe, average first pick on any creative choice left open to the AI: names, stories, palettes, layouts, slogans.

## Install

In Claude Code, after adding the marketplace (see the README at the top of this repository):

```
/plugin install antialgorithm@vetto-open
```

Or copy `skills/antialgorithm/` into `~/.claude/skills/`.

Before any creative answer (a name, a slogan, a story, a palette, a layout, an interface) it names the default most
people would give, then moves away from it with a reason taken from your project. Includes seed and move logs so its
own escapes do not turn into new habits, and a short list of the marks of default AI text.

- **Ask it:** "Name my bike-repair shop" or "Too generic, try again", or just let it trigger on open creative choices.
- **Needs:** nothing; Python 3 for the optional seed and move scripts (numpy and Pillow for the visual check).
- **Does not:** override what you asked for (ask for the plain version and you get it); touch code identifiers, bug
  fixes or texts whose form your own rules already set; invent facts to sound concrete.

## Licence

MIT, see `LICENSE`. Generated from the team's source by a script; do not edit by hand.
