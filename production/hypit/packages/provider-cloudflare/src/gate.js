// The money gate of this Provider when Hypit is used by hand (system/COST-RECORD.md, "Every paid path"). It is not a
// gate of its own: it runs Vetto's one cost record, tools/vetto-cost/vetto_cost.py, the same helper as the skill
// scripts (_gate.py) and studio.py. Before each paid Cloudflare call the brand's cap is asked with the call's estimate
// (`vetto_cost.py check`); a refusal stops the call in the engine's own words ("cap reached", or "over what is left of
// the cap"). After it the cost is written into Vetto (`vetto_cost.py record`), and a call that failed after Cloudflare
// took it is written too, at its estimate, marked "[failed, may be billed]". A call refused before it ran (an HTTP 4xx,
// no connection) counts nothing.
//
// The brand: VETTO_BRAND in the Hypit worker's environment (`VETTO_BRAND=<slug> hypit runtime up`). VETTO_URL and
// VETTO_KEYS come from that environment or engine/.env of the main checkout, as the helper reads them. No brand, no key,
// no helper or no answer from Vetto: the call does not run, and the Build fails with the reason. VETTO_COST=off is the
// person's own choice to pay without the check; the cost then waits in ~/.vetto/cost-pending.jsonl for
// `vetto_cost.py flush`.
//
// When the engine runs Hypit (the Cloudflare Container), the engine already asks the cap and counts every build
// (engine/lib/production.js, spend.js): there HYPIT_SPEND=engine (Dockerfile) and this gate stands aside, so nothing is
// counted twice. Never set it on the Mac for Hypit used by hand.
//
// No Hypit import here, so the engine's tests can load it without the Distribution (engine/test/money-gate.test.js).
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// production/hypit/packages/provider-cloudflare/src -> the repository's tools/vetto-cost
export const HELPER = path.resolve(HERE, "../../../../../tools/vetto-cost/vetto_cost.py");
export const FAILED = " [failed, may be billed]";

// Published rates (the model pages, and the same figures as studio.py): an estimate per call, in USD.
// Nano Banana Pro: about $0.13-0.15 for a 1K or 2K image; a 4K image has about twice the output tokens.
// Seedance per second at 720p / 480p; the standard model has no rate on its page, so it takes studio.py's $0.15 at both.
const SEEDANCE_PER_SECOND = {
  "bytedance/seedance-2.0-mini": { "720p": 0.09, "480p": 0.04 },
  "bytedance/seedance-2.0-fast": { "720p": 0.12, "480p": 0.06 },
  "bytedance/seedance-2.0": { "720p": 0.15, "480p": 0.15 },
};
const SPEECH_PER_CHARACTER = 0.000025;

export function estimateUsd(model, input = {}) {
  if (model === "google/nano-banana-pro") return String(input.image_size).toUpperCase() === "4K" ? 0.3 : 0.15;
  const video = SEEDANCE_PER_SECOND[model];
  if (video) return round((video[input.resolution] ?? video["720p"]) * (Number(input.duration) || 12));
  if (model === "inworld/tts-2") return round(Math.max(0.001, String(input.text ?? "").length * SPEECH_PER_CHARACTER));
  throw new Error(`No rate for ${model}: the money gate cannot estimate it`);
}
const round = usd => Math.round(usd * 10000) / 10000;

// Whether a failed call got as far as Cloudflare's work (it may have been billed). provider.js marks a refusal before
// the work with `billed: false`; anything else that failed after the request was sent may have been billed.
export const mayBeBilled = err => err?.billed !== false;

function helperRun(python, helper, args, env) {
  return new Promise(resolve => {
    execFile(python, ["-I", helper, ...args], { env, timeout: 60_000 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : -1) : 0, stdout: String(stdout), stderr: String(stderr), err });
    });
  });
}

export class SpendStop extends Error {
  constructor(message) {
    super(message);
    this.name = "SpendStop";
    this.code = "VETTO_SPEND_STOP";
    this.billed = false;
  }
}

// options: env (the worker's), helper (vetto_cost.py), python. Returns null when the engine counts (HYPIT_SPEND=engine).
export function createGate({ env = process.env, helper = env.VETTO_COST_PY || HELPER, python = env.VETTO_PYTHON || "python3" } = {}) {
  if (env.HYPIT_SPEND === "engine") return null;
  const stop = why => new SpendStop(`Vetto's money gate stopped this call, nothing was paid: ${why}`);

  // One paid call through the gate: check, call(), record. Returns call()'s result; throws SpendStop (call() never
  // ran) or call()'s own error, after the failure was written when it may have been billed.
  async function paid({ model, input, kind, need = "", report = async () => {} }, call) {
    const brand = String(env.VETTO_BRAND || "").trim();
    if (!brand) throw stop("no brand. Start the Hypit worker with the brand that pays: `hypit runtime down`, then `VETTO_BRAND=<slug> hypit runtime up` (the slug in Vetto's address, /b/<slug>/).");
    if (!fs.existsSync(helper)) throw stop(`${helper} is missing in this checkout: update it before a paid call.`);
    const usd = estimateUsd(model, input);
    const what = `hypit: ${String(need).slice(0, 40) || "build"} ${kind} (${model})`;
    const checked = await helperRun(python, helper, ["check", "--brand", brand, "--usd", String(usd)], env);
    if (checked.code !== 0) {
      const why = checked.stderr.trim().replace(/^STOP:\s*/u, "") || checked.err?.message || "Vetto could not be asked";
      throw stop(`${why} (brand ${brand}, this call ~$${usd.toFixed(2)})`);
    }
    let ans = {};
    try { ans = JSON.parse(checked.stdout); } catch { /* the helper always prints JSON on success */ }
    await report(ans.off ? `Vetto's check is off (VETTO_COST=off): ~$${usd.toFixed(2)} waits in ~/.vetto/cost-pending.jsonl`
      : `Vetto: allowed for ${brand}, ~$${usd.toFixed(2)}; the month after this call about ${ans.after_usd} of ${ans.cap_usd} USD`);
    let result;
    try {
      result = await call();
    } catch (err) {
      if (mayBeBilled(err)) {
        await record(brand, what + FAILED, usd);
        await report(`Vetto: the failed call counts at its estimate, ~$${usd.toFixed(2)} (it may have been billed)`);
      }
      throw err;
    }
    const rec = await record(brand, what, usd);
    await report(rec.pending ? "Vetto: the cost waits in ~/.vetto/cost-pending.jsonl (run vetto_cost.py flush)" : `Vetto: counted ~$${usd.toFixed(2)} for ${brand}`);
    return result;
  }

  // Never throws: what Vetto did not take waits in the helper's pending file.
  async function record(brand, what, usd) {
    const r = await helperRun(python, helper, ["record", "--brand", brand, "--usd", String(usd), "--provider", "cloudflare", "--what", what], env);
    try { return JSON.parse(r.stdout); } catch { return { pending: true, why: r.stderr.trim() || r.err?.message }; }
  }

  return { paid };
}
