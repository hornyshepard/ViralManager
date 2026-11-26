# Vetto MCP

Vetto's brand API (`engine/routes/api.js`) as tools for Claude, so the three tests (shop, affiliate, app) run through
Vetto while the team works in a Claude chat. Claude works each brand's test file, eight stages from research to
content (`engine/lib/stages.js`), with Vetto's method for each; Vetto keeps every version, the team's yes or veto, and
every dollar. Claude also runs the brand scan, makes the tracked links, starts the experiments and their A/B arms,
writes each evening's numbers, and reads the one number (ROAS) for every test. Money is spent only by the paid scan,
on the owner's word; ads are started by a person, or by Claude through the TikTok Ads MCP after a yes.

The way of working is the `vetto-tests` skill (`.agents/skills/vetto-tests/SKILL.md`).

No dependencies: Node 18 or later.

## 1. One key per brand

In Vetto, open the brand, then **Signal → Experiments → Claude's key**, and make a key. It belongs to you in that brand
(an owner or editor writes, a viewer reads). Making a new key ends the old one. Do it in each test brand.

## 2. Let /api/v1/* through Cloudflare Access

Once per environment, in Zero Trust: add the path `/api/v1/*` to the public application (`vetto-engine-staging public`,
policy `vetto-bypass`), like `/go/*` (`system/CLOUDFLARE.md`, "Cloudflare Access"). The key is the lock.
Or, without a public path: make an Access service token and set `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`.

## 3. Add it to Claude Code

```bash
claude mcp add vetto --scope user -e VETTO_URL=https://staging.vetto.world -e VETTO_KEYS="hongry-royalty=KEY1,affiliate=KEY2,nine-of-cups=KEY3" -- node /Users/dumitrubabara/Downloads/ViralManager/tools/vetto-mcp/server.mjs
```

The slugs are the brands' own (the `/b/<slug>/` in Vetto's address). The keys stay in your Claude settings, never in
the repository.

## The tools

| Tool | What it does |
|---|---|
| `vetto_scoreboard` | ROAS of every experiment of every brand: total, this week, last week, and each round's A/B call |
| `vetto_brands` | the brands with a key, their money, your role, the A/B rule |
| `vetto_experiments` | one brand in full: arms, link codes, days, rounds, weeks |
| `vetto_start_experiment`, `vetto_update_experiment` | an experiment: what counts as revenue and what one is worth |
| `vetto_add_arm`, `vetto_stop_arm` | an arm of a round, with its own `/go/` link; stop the loser |
| `vetto_save_day` | one arm, one day: spend, impressions, outcomes, revenue (clicks come from the link by themselves) |
| `vetto_links`, `vetto_make_link` | the tracked links and their taps |
| `vetto_insights` | what Vetto sees in its own data, worst first, each with its numbers, what to do and the tool (free) |
| `vetto_recommend` | Vetto writes a stage itself (its method, the stages before, onboarding, scan, vetoes, ADC notes, the chat's material): recommendations, insights, questions (one Claude call, under the cap) |
| `vetto_test_file` | the eight stages (research, profile, goals, channels, sale, look, system, content): state, what each lacks, the next one, content money, spend |
| `vetto_method` | Vetto's method for a stage: what to ask, the rules, the shape to save, what it builds on, past vetoes, the ADC notes |
| `vetto_stage`, `vetto_save_stage`, `vetto_decide` | one stage in full; a new version (proposed); the person's yes, or veto with the reason |
| `vetto_spend`, `vetto_spend_check`, `vetto_cost` | the month against the cap; may this paid call run; what the chat paid for |
| `vetto_scan_start`, `vetto_scan`, `vetto_scan_mark`, `vetto_scan_update` | the brand scan: start, what it found, the person's veto on a finding, written again |

## A day of the tests, in Claude

0. `vetto_insights`: Vetto says what it sees first. `vetto_test_file`: where each test stands; work the next stage with `vetto_method`, save it, ask the team.
1. Morning: make the pieces (the `vetto-studio` skill), a person says yes to each.
2. Each ad gets an arm: `vetto_add_arm` returns the address to put in the ad.
3. Evening: read the ads report (TikTok Ads MCP), the shop's "Buy" emails, the partner's sales and the app's Plus taps,
   then `vetto_save_day` for each arm.
4. `vetto_scoreboard` gives the table for Floris.
