# Parity: the platform and the MCP

<!-- Written by engine/scripts/parity.js from the code (routes/*.js, routes/api.js, tools/vetto-mcp/server.mjs, lib/parity.js). Do not edit by hand: run `npm run parity --prefix engine`. -->

VETTO.md section 11: everything that can be done in the platform can be done through the MCP, under the same name. This list says how far that is true today. An action has one name (lib/parity.js); the trace (lib/runs.js, Core → What Vetto did) names every request by it, whichever path it came by.

- Platform actions that change something: **262**
- Also in the MCP, under one shared action name: **15**
- Old flows, left out until the phase 6 clean-up: **29**
- Still to bring into the MCP: **218**
- MCP tools that write: **17**; MCP-only actions (no button in the platform yet): **4**
- MCP tools in all (reads included): **38**

## Shared actions

| Action | Platform | API (/api/v1) | MCP tool |
|---|---|---|---|
| `stage.decide` | `POST /core/test/:stage/decide` | `POST /api/v1/stages/:stage/decide` | `vetto_decide` |
| `stage.save` | — | `POST /api/v1/stages/:stage` | `vetto_save_stage` |
| `stage.recommend` | — | `POST /api/v1/stages/:stage/recommend` | `vetto_recommend` |
| `spend.check` | — | `POST /api/v1/spend/check` | `vetto_spend_check` |
| `cost.add` | — | `POST /api/v1/costs` | `vetto_cost` |
| `brand.create` | `POST /onboarding/new-brand` | `POST /api/v1/brands` | `vetto_create_brand` |
| `scan.start` | `POST /core/scan`<br>`POST /onboarding/scan` | `POST /api/v1/scan` | `vetto_scan_start` |
| `scan.mark` | `POST /core/scan/:id/mark` | `POST /api/v1/scan/:id/mark` | `vetto_scan_mark` |
| `scan.update` | `POST /core/scan/:id/update` | `POST /api/v1/scan/:id/update` | `vetto_scan_update` |
| `link.make` | `POST /links`<br>`POST /links/bio` | `POST /api/v1/links` | `vetto_make_link` |
| `experiment.start` | `POST /experiments` | `POST /api/v1/experiments` | `vetto_start_experiment` |
| `experiment.update` | `POST /experiments/:id` | `POST /api/v1/experiments/:id` | `vetto_update_experiment` |
| `experiment.arm.add` | `POST /experiments/:id/arms` | `POST /api/v1/experiments/:id/arms` | `vetto_add_arm` |
| `experiment.arm.stop` | `POST /experiments/arms/:id/stop` | `POST /api/v1/arms/:id/stop` | `vetto_stop_arm` |
| `experiment.day.save` | `POST /experiments/days` | `POST /api/v1/days` | `vetto_save_day` |
| `lens.watch` | `POST /radar/trends/terms` | `POST /api/v1/lens/watch` | `lens_watch` |
| `lens.scan` | `POST /radar/trends/scan` | `POST /api/v1/lens/scan` | `lens_scan_now` |

Every API write route has a shared name.

## Every platform action

| Route | File | In the MCP | Note |
|---|---|---|---|
| `POST /account-plans/:id` | account-plans.js | — |  |
| `POST /units/:id/ads/:set/:i/video` | ad-video.js | — |  |
| `POST /productions/:id/make-ad` | ad-video.js | — |  |
| `POST /library/adapt` | ad-video.js | — |  |
| `POST /account` | admin.js | — |  |
| `POST /admin/users/:id/password` | admin.js | — |  |
| `POST /batch/generate` | batch.js | — |  |
| `POST /batch/generate/clear` | batch.js | — |  |
| `POST /batch/adapt` | batch.js | — |  |
| `POST /productions/:id/headlines` | batch.js | — |  |
| `DELETE who` | board.js | — |  |
| `POST /batches/api/pick` | board.js | — |  |
| `POST /batches/api/new` | board.js | — |  |
| `POST /batches/api/angle/delete` | board.js | — |  |
| `POST /batches/api/angle` | board.js | — |  |
| `POST /batches/api/:id` | board.js | — |  |
| `POST /batches/api/:id/file` | board.js | — |  |
| `POST /batches/api/:id/file/remove` | board.js | — |  |
| `POST /batches/api/:id/unit/add` | board.js | — |  |
| `POST /batches/api/:id/unit/remove` | board.js | — |  |
| `POST /batches/api/:id/unit/restore` | board.js | — |  |
| `POST /batches/api/:id/unit/join` | board.js | — |  |
| `POST /batches/api/unit/unjoin` | board.js | — |  |
| `POST /batches/api/:id/delete` | board.js | — |  |
| `POST /batches/api/:id/restore` | board.js | — |  |
| `POST /batches/api/:id/copy` | board.js | — |  |
| `POST /batches` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/copy` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/delete` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/restore` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/unit/add` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/unit/remove` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/unit/restore` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/file/remove` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/:id/tactic/delete` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /batches/tactics/restore` | board.js | — | old: board forms without script (the board uses /batches/api) |
| `POST /brand/files/:kind` | brand-files.js | — |  |
| `POST /core/scan` | brand-scan.js | `vetto_scan_start` (`scan.start`) |  |
| `POST /core/scan/:id/mark` | brand-scan.js | `vetto_scan_mark` (`scan.mark`) |  |
| `POST /core/scan/:id/update` | brand-scan.js | `vetto_scan_update` (`scan.update`) |  |
| `POST /brand/learned/forget` | brand.js | — |  |
| `POST /brand/learned/remember` | brand.js | — |  |
| `POST /brand` | brand.js | — |  |
| `POST /brand/rules/:id/strength` | brand.js | — |  |
| `POST /brand/proposals/:id` | brand.js | — |  |
| `POST /brand/suggest` | brand.js | — |  |
| `POST /brand/vetoes/learn` | brand.js | — |  |
| `POST /brand/tests/:key/result` | brand.js | — |  |
| `POST /radar/brands/study` | brands.js | — |  |
| `POST /radar/brands/compare` | brands.js | — |  |
| `POST /radar/brands/:platform/:handle/profile` | brands.js | — |  |
| `POST /campaigns` | campaigns.js | — |  |
| `POST /campaigns/:id/steps/:step/propose` | campaigns.js | — |  |
| `POST /campaigns/:id/steps/:step/edit` | campaigns.js | — |  |
| `POST /campaigns/:id/steps/:step/approve` | campaigns.js | — |  |
| `POST /campaigns/:id/steps/:step/reopen` | campaigns.js | — |  |
| `POST /campaigns/:id/brief/reject` | campaigns.js | — |  |
| `POST /campaigns/:id/routes/:k/kill` | campaigns.js | — |  |
| `POST /campaigns/:id/routes/:k/revive` | campaigns.js | — |  |
| `POST /campaigns/:id/slots/:slot/skip` | campaigns.js | — |  |
| `POST /campaigns/:id/slots/:slot/unskip` | campaigns.js | — |  |
| `POST /campaigns/:id/name` | campaigns.js | — |  |
| `POST /campaigns/:id/archive` | campaigns.js | — |  |
| `POST /campaigns/:id/restore` | campaigns.js | — |  |
| `POST /campaigns/:id/make/:slot` | campaigns.js | — |  |
| `POST /productions/:id/covers/draft` | carousel-covers.js | — |  |
| `POST /productions/:id/covers/pick` | carousel-covers.js | — |  |
| `POST /productions/:id/finals` | carousel-covers.js | — |  |
| `POST /productions/carousel` | carousels.js | — |  |
| `POST /productions/:id/carousel` | carousels.js | — |  |
| `POST /productions/:id/carousel/generate` | carousels.js | — |  |
| `POST /productions/:id/carousel/video` | carousels.js | — |  |
| `POST /characters/put` | characters.js | — |  |
| `POST /characters/swaps/:id/route` | characters.js | — |  |
| `POST /characters/swaps/:id/rewrite` | characters.js | — |  |
| `POST /characters/swaps/:id/make` | characters.js | — |  |
| `POST /characters/swaps/:id/anchor` | characters.js | — |  |
| `POST /characters/swaps/:id/anchor/redo` | characters.js | — |  |
| `POST /characters/swaps/:id/background` | characters.js | — |  |
| `POST /characters/swaps/:id/piece` | characters.js | — |  |
| `POST /radar/:id/clean` | clean.js | — |  |
| `POST /radar/download` | clean.js | — |  |
| `POST /api/clean` | clean.js | — |  |
| `POST /join/:token` | core.js | — |  |
| `POST /connect/demo` | core.js | — |  |
| `POST /connect/disconnect` | core.js | — |  |
| `POST /connect/test` | core.js | — |  |
| `PUT /r16/layout/:space` | dashboards.js | — |  |
| `POST /drops` | drops.js | — | old: merch fake door |
| `POST /drops/:id/toggle` | drops.js | — | old: merch fake door |
| `POST /brand/end-clip` | end-clip.js | — |  |
| `POST /brand/end-clip/remove` | end-clip.js | — |  |
| `POST /experiments/key` | experiments.js | — |  |
| `POST /experiments` | experiments.js | `vetto_start_experiment` (`experiment.start`) |  |
| `POST /experiments/days` | experiments.js | `vetto_save_day` (`experiment.day.save`) |  |
| `POST /experiments/days/delete` | experiments.js | — |  |
| `POST /experiments/arms/:id/stop` | experiments.js | `vetto_stop_arm` (`experiment.arm.stop`) |  |
| `POST /experiments/:id/arms` | experiments.js | `vetto_add_arm` (`experiment.arm.add`) |  |
| `POST /experiments/:id` | experiments.js | `vetto_update_experiment` (`experiment.update`) |  |
| `POST /flows/chat` | flows.js | — |  |
| `POST /flows/new` | flows.js | — |  |
| `POST /flows/:id/delete` | flows.js | — |  |
| `POST /flows/api/:id/save` | flows.js | — |  |
| `POST /flows/api/:id/start` | flows.js | — |  |
| `POST /flows/api/:id/answer` | flows.js | — |  |
| `POST /flows/api/:id/reset` | flows.js | — |  |
| `POST /flows/api/:id/rules` | flows.js | — |  |
| `POST /footage` | footage.js | — |  |
| `POST /api/footage` | footage.js | — |  |
| `POST /footage/:id/make` | footage.js | — |  |
| `POST /footage/:id/aside` | footage.js | — |  |
| `POST /footage/:id/back` | footage.js | — |  |
| `POST /gates/1/:id` | gates.js | — |  |
| `POST /gates/1/undo` | gates.js | — |  |
| `POST /gates/panel/members` | gates.js | — |  |
| `POST /gates/panel/members/:id/delete` | gates.js | — |  |
| `POST /gates/panel/rounds` | gates.js | — |  |
| `POST /gates/panel/rounds/:id/close` | gates.js | — |  |
| `POST /gates/2/:id` | gates.js | — |  |
| `POST /ideas/archive-older` | ideas.js | — |  |
| `POST /ideas/restore` | ideas.js | — |  |
| `POST /ideas/:id/remix` | ideas.js | — |  |
| `POST /ideas/:id/remix/:set/use` | ideas.js | — |  |
| `POST /studio/judge` | judge.js | — |  |
| `POST /learning/proposals/:id` | learning.js | — |  |
| `POST /library/pin` | library.js | — |  |
| `POST /library/unpin` | library.js | — |  |
| `POST /library/import` | library.js | — |  |
| `POST /links` | links.js | `vetto_make_link` (`link.make`) |  |
| `POST /links/bio` | links.js | `vetto_make_link` (`link.make`) |  |
| `POST /links/:id/archive` | links.js | — |  |
| `POST /links/downloads` | links.js | — |  |
| `POST /links/downloads/delete` | links.js | — |  |
| `POST /signal/goal.json` | links.js | — |  |
| `POST /signal/numbers.json` | links.js | — |  |
| `POST /stage/store/read` | marketing.js | — |  |
| `POST /stage/store/audit` | marketing.js | — |  |
| `POST /stage/store/choose` | marketing.js | — |  |
| `POST /stage/tests` | marketing.js | — |  |
| `POST /stage/tests/:id/read` | marketing.js | — |  |
| `POST /stage/tests/:id/status` | marketing.js | — |  |
| `POST /studio/hooks` | marketing.js | — |  |
| `POST /studio/hooks/choose` | marketing.js | — |  |
| `POST /productions/:id/method/recipe` | method.js | — |  |
| `POST /productions/:id/method/steps` | method.js | — |  |
| `POST /productions/:id/method/qa` | method.js | — |  |
| `POST /onboarding/new-brand` | onboarding.js | `vetto_create_brand` (`brand.create`) |  |
| `POST /onboarding/account` | onboarding.js | — |  |
| `POST /onboarding/brand` | onboarding.js | — |  |
| `POST /onboarding/understood` | onboarding.js | — |  |
| `POST /onboarding/scan` | onboarding.js | `vetto_scan_start` (`scan.start`) |  |
| `PUT /onboarding/tour` | onboarding.js | — |  |
| `POST /paid/setting` | paid.js | — |  |
| `POST /paid/defaults` | paid.js | — |  |
| `POST /paid/import` | paid.js | — |  |
| `POST /paid/choice` | paid.js | — |  |
| `POST /productions/:id/tiktok` | posting.js | — |  |
| `POST /productions/:id/tiktok/status` | posting.js | — |  |
| `POST /productions/:id/tiktok/link` | posting.js | — |  |
| `POST /productions/:id/tiktok/pull` | posting.js | — |  |
| `POST /productions/:id/tiktok/simulate` | posting.js | — |  |
| `POST /downloads` | posting.js | — |  |
| `POST /downloads/:day/delete` | posting.js | — |  |
| `POST /to-post/bulk` | posting.js | — |  |
| `POST /to-post/:id/posted` | posting.js | — |  |
| `POST /to-post/:id/account` | posting.js | — |  |
| `POST /to-post/:id/numbers` | posting.js | — |  |
| `POST /to-post/posts/:postId/link` | posting.js | — |  |
| `POST /to-post/posts/:postId/remove` | posting.js | — |  |
| `POST /to-post/accounts` | posting.js | — |  |
| `POST /to-post/accounts/import` | posting.js | — |  |
| `POST /to-post/accounts/:id` | posting.js | — |  |
| `POST /to-post/accounts/:id/archive` | posting.js | — |  |
| `POST /to-post/accounts/:id/restore` | posting.js | — |  |
| `POST /to-post/tonight/post` | posting.js | — |  |
| `POST /to-post/tonight` | posting.js | — |  |
| `POST /radar/:id/adaptations/:n/develop` | productions.js | — |  |
| `POST /radar/:id/adaptations/:n/original` | productions.js | — |  |
| `POST /productions/:id/generate` | productions.js | — |  |
| `POST /productions/:id/clips` | productions.js | — |  |
| `POST /productions/:id/pictures/redo` | productions.js | — |  |
| `POST /productions/:id/pick-up` | productions.js | — |  |
| `POST /productions/upload` | productions.js | — |  |
| `POST /productions/:id/song` | productions.js | — |  |
| `POST /productions/:id/mix` | productions.js | — |  |
| `POST /productions/:id/footage` | productions.js | — |  |
| `POST /productions/:id/iterate` | productions.js | — |  |
| `POST /productions/:id/again` | productions.js | — |  |
| `POST /productions/:id/more-feedme` | productions.js | — | old: one brand only |
| `POST /productions/:id/more-feedme/undo` | productions.js | — | old: one brand only |
| `POST /productions/:id/look` | productions.js | — |  |
| `POST /productions/:id/delete` | productions.js | — |  |
| `POST /productions/:id/send` | publish.js | — |  |
| `POST /publications/:id/status` | publish.js | — |  |
| `POST /publications/:id/abandon` | publish.js | — |  |
| `POST /api/radar` | radar.js | — |  |
| `POST /radar` | radar.js | — |  |
| `POST /radar/tensions` | radar.js | — |  |
| `POST /radar/patterns/relabel` | radar.js | — |  |
| `POST /radar/:id/upload` | radar.js | — |  |
| `POST /radar/:id` | radar.js | — |  |
| `POST /radar/:id/archive` | radar.js | — |  |
| `POST /radar/:id/restore` | radar.js | — |  |
| `POST /radar/:id/delete` | radar.js | — |  |
| `POST /radar/:id/parts/read` | radar.js | — |  |
| `POST /radar/:id/parts` | radar.js | — |  |
| `POST /radar/:id/chat` | radar.js | — |  |
| `POST /radar/:id/chat/retry` | radar.js | — |  |
| `POST /radar/:id/chat/:mid/make` | radar.js | — |  |
| `POST /radar/:id/chat/:mid/save` | radar.js | — |  |
| `POST /radar/:id/adaptations/:n/more-feedme` | radar.js | — | old: one brand only |
| `POST /radar/:id/adaptations/:n/more-feedme/undo` | radar.js | — | old: one brand only |
| `POST /radar/:id/analyze` | radar.js | — |  |
| `POST /sprints/:id/skill-tests` | skilltests.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /skill-tests/:id/vote` | skilltests.js | — |  |
| `POST /skill-tests/:id/close` | skilltests.js | — |  |
| `POST /skill-tests/:id/delete` | skilltests.js | — |  |
| `POST /stage/spend` | spend.js | — |  |
| `POST /sprints` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/rules` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/lock` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/generate` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/lines` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/concepts` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /concepts/:id/script` | sprints.js | — |  |
| `POST /concepts/:id/produce` | sprints.js | — |  |
| `POST /concepts/:id/assets` | sprints.js | — |  |
| `POST /concepts/:id/variants` | sprints.js | — |  |
| `POST /concepts/:id/iterate` | sprints.js | — |  |
| `POST /variants/:id/edit` | sprints.js | — |  |
| `POST /variants/:id/delete` | sprints.js | — |  |
| `POST /variants/:id/publish` | sprints.js | — |  |
| `POST /variants/:id/status` | sprints.js | — |  |
| `POST /variants/:id/simulate` | sprints.js | — |  |
| `POST /variants/:id/link` | sprints.js | — |  |
| `POST /variants/:id/pull` | sprints.js | — |  |
| `POST /variants/:id/metrics` | sprints.js | — |  |
| `POST /sprints/:id/pull` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/decide` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /sprints/:id/close` | sprints.js | — | old: sprint tests (off the tabs since 2 Nov) |
| `POST /statics` | statics.js | — |  |
| `POST /productions/:id/static` | statics.js | — |  |
| `POST /productions/:id/static/generate` | statics.js | — |  |
| `POST /productions/:id/reframe` | statics.js | — |  |
| `POST /taste/:id` | taste.js | — |  |
| `POST /core/test/:stage/decide` | test-file.js | `vetto_decide` (`stage.decide`) |  |
| `POST /tiktok/target.json` | tiktok.js | — |  |
| `POST /today/pick` | today.js | — |  |
| `POST /today/build` | today.js | — |  |
| `POST /radar/trends/terms` | trends.js | `lens_watch` (`lens.watch`) |  |
| `POST /radar/trends/scan` | trends.js | `lens_scan_now` (`lens.scan`) |  |
| `POST /radar/trends/save` | trends.js | — |  |
| `POST /units/:id/ad-plan/launch` | units.js | — |  |
| `POST /units/:id/ad-plan/launches/:launch/on` | units.js | — |  |
| `POST /units/:id/ad-plan/launches/:launch/pause` | units.js | — |  |
| `POST /units/:id/ads/:set/:i/more-feedme` | units.js | — | old: one brand only |
| `POST /units/:id/ads/:set/:i/more-feedme/undo` | units.js | — | old: one brand only |
| `POST /units/:id/ads` | units.js | — |  |
| `POST /design/look` | vetto.js | — |  |
| `POST /design` | vetto.js | — |  |
| `POST /productions/:id/voice` | voice.js | — |  |
