"""The money gate of this skill's paid scripts (swap_frame, replace_video, grok_edit, aleph_edit). It is not a gate of
its own: it calls Vetto's one cost record, tools/vetto-cost/vetto_cost.py (system/COST-RECORD.md). Before the paid call
Vetto is asked whether the brand's monthly cap allows the estimate (no brand, or no room: the call does not run); after
it the cost is written into Vetto, success or failure. A call that failed after Cloudflare took it may have been billed,
so it counts at its estimate; one refused before it ran (an HTTP 4xx) counts nothing.

The brand: --brand SLUG, else VETTO_BRAND. VETTO_URL and VETTO_KEYS come from the environment or engine/.env of the
main checkout. VETTO_COST=off runs without the check (the person's own choice); the cost then waits for
`vetto_cost.py flush`.
"""
import json, os, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def vetto_cost(root):
    """tools/vetto-cost/vetto_cost.py from the repo this skill was read from, then from the team's Vetto folder."""
    sys.path[:0] = [os.path.join(HERE, "../../../../tools/vetto-cost"), os.path.join(root, "tools/vetto-cost")]
    try:
        import vetto_cost as vc
    except ImportError:
        sys.exit("STOP: tools/vetto-cost/vetto_cost.py is missing in this checkout: update it before a paid call")
    return vc


def add_brand(parser):
    parser.add_argument("--brand", default=os.environ.get("VETTO_BRAND"),
                        help="the brand that pays (its slug in Vetto); its cap is asked before the call (default: VETTO_BRAND)")


def urls(o):
    if isinstance(o, str):
        if o.startswith("https://"):
            yield o
    elif isinstance(o, dict):
        for v in o.values():
            yield from urls(v)
    elif isinstance(o, list):
        for v in o:
            yield from urls(v)


def cf_run(vc, req, timeout):
    """One Cloudflare Workers AI call: the URL of its result. An HTTP 4xx is a refusal before it ran (vc.Refused,
    nothing billed); anything else that fails after the request was sent may have been billed (RuntimeError)."""
    try:
        body = json.load(urllib.request.urlopen(req, timeout=timeout))
    except urllib.error.HTTPError as err:
        msg = f"HTTP {err.code}: {err.read().decode(errors='replace')[:800]}"
        raise (vc.Refused(msg) if 400 <= err.code < 500 else RuntimeError(msg)) from None
    url = next(urls(body.get("result", body)), None)
    if body.get("success") is False or not url:
        raise RuntimeError(json.dumps(body)[:800])
    return url


def run(a, root, usd, what, fn, provider="cloudflare"):
    """The paid call fn() through Vetto's gate. Returns fn()'s result; stops the script (exit) when the cap does not
    allow it or the call failed (the failure is written first when it may have been billed)."""
    vc = vetto_cost(root)
    try:
        result, _ = vc.paid(a.brand, usd, f"character-swap: {what}", provider, fn)
    except vc.CostError as e:
        sys.exit(f"STOP, not run: {e} (VETTO_COST=off runs it without Vetto's check; the cost then waits for flush)")
    except Exception as e:
        sys.exit(f"FAILED: {e}")
    return result
