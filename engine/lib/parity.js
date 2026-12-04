// One name per action, the same on both paths (VETTO.md section 11, "Full parity ... under the same name"; phase 2).
// A route on the platform and its twin in /api/v1 map to one action name, and the MCP tool that calls the /api/v1 route
// is listed with it. The trace (lib/runs.js) names every run by its action, so the same request made in the platform
// and through the MCP shows under one name. scripts/parity.js writes the full list (system/PARITY.md) from the routes
// and this table; an action that is not here is named after its route.
//
// [action, platform routes, /api/v1 routes, MCP tool]
export const ACTIONS = [
  ['stage.decide', ['POST /core/test/:stage/decide'], ['POST /api/v1/stages/:stage/decide'], 'vetto_decide'],
  ['stage.save', [], ['POST /api/v1/stages/:stage'], 'vetto_save_stage'],
  ['stage.recommend', [], ['POST /api/v1/stages/:stage/recommend'], 'vetto_recommend'],
  ['spend.check', [], ['POST /api/v1/spend/check'], 'vetto_spend_check'],
  ['cost.add', [], ['POST /api/v1/costs'], 'vetto_cost'],
  ['brand.create', ['POST /onboarding/new-brand'], ['POST /api/v1/brands'], 'vetto_create_brand'],
  ['scan.start', ['POST /core/scan', 'POST /onboarding/scan'], ['POST /api/v1/scan'], 'vetto_scan_start'],
  ['scan.mark', ['POST /core/scan/:id/mark'], ['POST /api/v1/scan/:id/mark'], 'vetto_scan_mark'],
  ['scan.update', ['POST /core/scan/:id/update'], ['POST /api/v1/scan/:id/update'], 'vetto_scan_update'],
  ['link.make', ['POST /links', 'POST /links/bio'], ['POST /api/v1/links'], 'vetto_make_link'],
  ['experiment.start', ['POST /experiments'], ['POST /api/v1/experiments'], 'vetto_start_experiment'],
  ['experiment.update', ['POST /experiments/:id'], ['POST /api/v1/experiments/:id'], 'vetto_update_experiment'],
  ['experiment.arm.add', ['POST /experiments/:id/arms'], ['POST /api/v1/experiments/:id/arms'], 'vetto_add_arm'],
  ['experiment.arm.stop', ['POST /experiments/arms/:id/stop'], ['POST /api/v1/arms/:id/stop'], 'vetto_stop_arm'],
  ['experiment.day.save', ['POST /experiments/days'], ['POST /api/v1/days'], 'vetto_save_day'],
  ['lens.watch', ['POST /radar/trends/terms'], ['POST /api/v1/lens/watch'], 'lens_watch'],
  ['lens.scan', ['POST /radar/trends/scan'], ['POST /api/v1/lens/scan'], 'lens_scan_now'],
];

const byRoute = new Map();
for (const [action, web, api] of ACTIONS) for (const r of [...web, ...api]) byRoute.set(r, action);

// "POST /core/test/:stage/decide" → "stage.decide"; a route not in the table → its own words ("post /batches/api/new").
export function actionOf(route) {
  if (!route) return 'other';
  return byRoute.get(route) || route.toLowerCase().replace(/\s+/, ' ');
}
