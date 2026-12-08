"""The money gate of this skill's paid scripts (swap_frame, replace_video, grok_edit, aleph_edit). It is not a gate of
its own: it calls Vetto's one cost record, tools/vetto-cost/vetto_cost.py (system/COST-RECORD.md). Before the paid call
Vetto is asked whether the brand's monthly cap allows the estimate (no brand, or no room: the call does not run); after
it the cost is written into Vetto, success or failure. A call that failed after Cloudflare took it may have been billed,
so it counts at its estimate; one refused before it ran (an HTTP 4xx) counts nothing.

The brand: --brand SLUG, else VETTO_BRAND. VETTO_URL and VETTO_KEYS come from the environment or engine/.env of the
main checkout. VETTO_COST=off runs without the check (the person's own choice); the cost then waits for
`vetto_cost.py flush`.

The piece (phase 4 B, tools/vetto-cost/vetto_piece.py): --piece pc_... (or VETTO_PIECE), the piece in Vetto this output
belongs to, usually the vetto-studio job's ("piece" in its job.json). Then the call moves it to sent to generation, its
cost is written on the piece, and made() links the output file and moves it to generated. Without a piece the script
says plainly that its output is NOT saved in Vetto, and how to save it.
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
    parser.add_argument("--piece", default=os.environ.get("VETTO_PIECE"),
                        help="the piece in Vetto this output is for (pc_..., default VETTO_PIECE): its state, file and cost")


def vetto_piece(root):
    """tools/vetto-cost/vetto_piece.py, found like vetto_cost(); None (said plainly) when it is missing."""
    vetto_cost(root)
    try:
        import vetto_piece as vp
    except ImportError:
        print("NOT SAVED IN VETTO: tools/vetto-cost/vetto_piece.py is missing in this checkout", file=sys.stderr)
        return None
    return vp


def made(a, root, path):
    """After the output is written: link it to the piece and move the piece to generated. Never stops the script."""
    if getattr(a, "dry", False):
        return
    if not getattr(a, "piece", None):
        print(f"NOT SAVED IN VETTO: {path} belongs to no piece. To save it: python3 tools/vetto-cost/vetto_piece.py "
              f"state --brand {a.brand or 'SLUG'} --piece pc_... --to generated --file {path} (a piece from the "
              "vetto-studio job, or vetto_piece.py new), or the MCP tools vetto_piece_files and vetto_piece_state",
              file=sys.stderr)
        return
    vp = vetto_piece(root)
    if vp:
        p = vp.move(a.brand, a.piece, "generated", files=[path], skill="character-swap") if _before(vp, a, "generated") \
            else vp.add_files(a.brand, a.piece, [path], skill="character-swap")
        if p:
            print(f"Vetto: {vp.state_line(p)}")


def _before(vp, a, state):
    """Whether the piece is still before `state` (a piece only moves forward here; a later round only adds its files)."""
    try:
        now = vp.show(a.brand, a.piece).get("state")
    except vp.NotSaved:
        return True   # move() then says plainly why it is not saved
    return now is None or (now in vp.STATES and vp.STATES.index(now) < vp.STATES.index(state))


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
    piece = getattr(a, "piece", None)

    def go():
        if piece:   # Vetto allowed it: the piece is sent to generation (only forward), then the call
            vp = vetto_piece(root)
            if vp and _before(vp, a, "sent_to_generation"):
                vp.move(a.brand, piece, "sent_to_generation", skill="character-swap")
        return fn()
    try:
        result, _ = vc.paid(a.brand, usd, f"character-swap: {what}", provider, go, piece=piece)
    except vc.CostError as e:
        sys.exit(f"STOP, not run: {e} (VETTO_COST=off runs it without Vetto's check; the cost then waits for flush)")
    except Exception as e:
        sys.exit(f"FAILED: {e}")
    return result
