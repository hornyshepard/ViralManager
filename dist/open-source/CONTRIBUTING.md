# Contributing

**The source of truth is the Vetto repository**, not this folder. The four skills live in `.agents/skills/` on the
Vetto repository's `main` branch, where the team uses and improves them every day. This marketplace is generated from
there by `build.mjs`, one plugin per skill under `plugins/<name>/` (manifests from `plugins.json`); nothing under
`plugins/` or `.claude-plugin/` is edited by hand, because the next build overwrites it.

## How a change gets here

1. Change the skill in the Vetto repository (`.agents/skills/<name>/`), through a pull request into `main`.
2. If the change adds text that must not leave the team (a name, a client, an internal tool, a third-party example),
   add the scrub for it in `overrides/<name>/`:
   - `rules.json`: `drop` (files left out), `edits` (exact text replaced in one file; the build stops if the text is
     no longer in the source, so a changed source is never shipped half-scrubbed), `replace` (text replaced in every
     file of the skill);
   - `files/<path>`: a whole file that replaces the source file at the same path, when most of it must be rewritten.
3. Run the build from the repository root. It rebuilds `plugins/` and the marketplace, and runs the leak check:

   ```
   node dist/open-source/build.mjs
   ```

4. The leak check (`check.mjs`, terms in `check.config.json`) fails on a banned name, an absolute path from someone's
   machine, an image copied from the source skills, or anything that looks like a key. Add every new team, brand or
   client name to `check.config.json` before it can leak. Never weaken the check to make a build pass.
5. Bump the version of every plugin whose skill changed, in `plugins.json`, and build again.
6. Read every changed `SKILL.md` once for sense, then commit the source change, the overrides and the rebuilt
   `plugins/` together.

## Issues and ideas

Open an issue or a pull request against this plugin with what you saw and an example request. A fix lands in the Vetto
repository first and reaches this plugin with the next build. The skills keep the same names as in the Vetto
repository (`video-study`, `reverse-brand-identity`, `ad-ladder`, `antialgorithm`).

Skills that were folded into these four are kept in the Vetto repository under `.agents/skills-archive/`; they are not
part of this plugin.
