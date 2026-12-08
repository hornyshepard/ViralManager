#!/usr/bin/env python3
"""Vetto's one cost record, for scripts that pay a provider outside the engine (system/COST-RECORD.md).

Before a paid call, after the person's yes:  check(brand, usd)   -> stops when the brand's cap does not allow it
After it, success or failure:                 after(brand, what, provider, usd, ok=..., started=...)
Both in one, for a script:                    paid(brand, usd, what, provider, run)   -> the one gate (below)

Both go to the brand's API (POST /api/v1/spend/check, POST /api/v1/costs), the same calls as the Vetto MCP's
vetto_spend_check and vetto_cost. Standard library only: another repository may copy this one file.

Settings, from the environment first, then from ~/.vetto/config.env (VETTO_ENV_FILE to point elsewhere):
  VETTO_URL      e.g. https://staging.vetto.world
  VETTO_KEYS     one key per brand, "slug=key,slug=key" (in Vetto: Signal -> Experiments -> Claude's key)
  CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET   only when /api/v1/* is not a public path in Cloudflare Access
  VETTO_COST=off the person chose to pay without Vetto's check; costs wait in ~/.vetto/cost-pending.jsonl

  vetto_cost.py check  --brand SLUG --usd 0.45 [--kind ads]
  vetto_cost.py record --brand SLUG --usd 0.45 --provider cloudflare --what "studio: JOB image (MODEL)" [--failed]
                       [--piece pc_...]
  vetto_cost.py flush  send what waited in the pending file

--kind ads asks the brand's ads cap instead of its generation cap. --failed: the call failed after the provider took it;
it may have been billed, so it counts at its estimate, marked "[failed, may be billed]".
Exit codes: 0 fine, 2 STOP (the cap does not allow it, or Vetto could not be asked).
"""
import argparse, json, os, re, socket, sys, time
import urllib.error, urllib.request

MAIN_ENV = os.path.expanduser(os.environ.get("VETTO_ENV_FILE") or "~/.vetto/config.env")
PENDING = os.path.expanduser("~/.vetto/cost-pending.jsonl")
NAMES = ("VETTO_URL", "VETTO_KEYS", "CF_ACCESS_CLIENT_ID", "CF_ACCESS_CLIENT_SECRET", "VETTO_COST")


class CostError(Exception):
    """The paid call must not run: the cap is reached, or Vetto could not be asked."""


def settings():
    vals = {}
    if os.path.exists(MAIN_ENV):
        for line in open(MAIN_ENV):
            m = re.match(r"^([A-Z_]+)=(.*)$", line.strip())
            if m and m.group(1) in NAMES:
                vals[m.group(1)] = m.group(2).strip().strip('"')
    vals.update({k: os.environ[k] for k in NAMES if os.environ.get(k)})
    return vals


def off():
    return settings().get("VETTO_COST", "").lower() == "off"


def _key(s, brand):
    keys = dict(p.split("=", 1) for p in s.get("VETTO_KEYS", "").split(",") if "=" in p)
    keys = {k.strip(): v.strip() for k, v in keys.items()}
    if not brand:
        raise CostError("Name the brand (its slug in Vetto) before a paid call.")
    if brand not in keys:
        raise CostError(f"No Vetto key for brand '{brand}' in VETTO_KEYS (have: {', '.join(keys) or 'none'}).")
    return keys[brand]


def _call(brand, method, path, body):
    s = settings()
    url = s.get("VETTO_URL", "").rstrip("/")
    if not url:
        raise CostError("VETTO_URL is not set (environment or ~/.vetto/config.env).")
    headers = {"authorization": f"Bearer {_key(s, brand)}", "accept": "application/json",
               "content-type": "application/json", "user-agent": "vetto-cost/1"}
    if s.get("CF_ACCESS_CLIENT_ID"):
        headers["CF-Access-Client-Id"] = s["CF_ACCESS_CLIENT_ID"]
        headers["CF-Access-Client-Secret"] = s.get("CF_ACCESS_CLIENT_SECRET", "")
    req = urllib.request.Request(f"{url}/api/v1{path}", method=method, headers=headers,
                                 data=json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        raise CostError(f"Vetto answered {e.code}: {e.read()[:300].decode('utf-8', 'replace')}")
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
        raise CostError(f"Vetto could not be reached at {url}: {e}")


def check(brand, usd, kind="generation"):
    """Before a paid call. Returns Vetto's answer; raises CostError when the call must not run.
    kind: "generation" (the brand's monthly cap) or "ads" (its ads cap).
    With VETTO_COST=off it asks nothing and returns {"allowed": True, "off": True}."""
    if off():
        return {"allowed": True, "off": True}
    body = {"usd": round(float(usd), 4)}
    if kind == "ads":
        body["kind"] = "ads"
    ans = _call(brand, "POST", "/spend/check", body)
    if not ans.get("allowed"):
        raise CostError(ans.get("why") or "The brand's monthly cap does not allow this call.")
    return ans


def _pend(row, why):
    os.makedirs(os.path.dirname(PENDING), exist_ok=True)
    with open(PENDING, "a") as f:
        f.write(json.dumps({**row, "at": time.strftime("%Y-%m-%dT%H:%M:%S"), "why": why}, ensure_ascii=False) + "\n")


def _send(row):
    """One cost row to Vetto: on its piece (POST /pieces/:id/costs, phase 4 B) when it names one, else on the brand."""
    if row.get("piece"):
        try:
            return _call(row["brand"], "POST", f"/pieces/{row['piece']}/costs",
                         {k: row[k] for k in ("what", "provider", "usd") if k in row})
        except CostError as e:
            if "answered 404" not in str(e):
                raise
            # no such piece in this brand: the money still counts, on the brand, and says which piece it was for
            row = {**row, "what": f"{row['what']} (piece {row['piece']} not found)"[:200]}
    return _call(row["brand"], "POST", "/costs", {k: row[k] for k in ("what", "provider", "usd", "stage") if k in row})


def record(brand, what, provider, usd, stage=None, piece=None):
    """After a paid call. Never raises: what Vetto did not take waits in the pending file for flush().
    piece: the piece (pc_...) the call was paid for (default VETTO_PIECE); its cost then shows on the piece and still
    counts under the brand's cap, once."""
    row = {"brand": brand, "what": str(what)[:200], "provider": provider or "", "usd": round(float(usd), 4)}
    if stage:
        row["stage"] = stage
    piece = piece or os.environ.get("VETTO_PIECE")
    if piece:
        row["piece"] = re.sub(r"[^\w-]", "", str(piece))[:40]
    if off():
        _pend(row, "VETTO_COST=off")
        return {"pending": True}
    try:
        return _send(row)
    except CostError as e:
        _pend(row, str(e))
        return {"pending": True, "why": str(e)}


FAILED = " [failed, may be billed]"


class Refused(Exception):
    """Raised by a paid call's run() when the provider refused it before any work: nothing was billed."""


def may_be_billed(err):
    """Whether a failed provider request got as far as the provider's work, so it may have been billed. An HTTP 4xx
    on the request, a refused connection or an unknown host: refused before it ran. A timeout, a 5xx, a broken
    answer, a failed download of the result: it may have run."""
    if isinstance(err, Refused):
        return False
    if isinstance(err, urllib.error.HTTPError):
        return not 400 <= err.code < 500
    if isinstance(err, urllib.error.URLError) and isinstance(err.reason, (ConnectionRefusedError, socket.gaierror)):
        return False
    return True


def after(brand, what, provider, usd, ok=True, started=True, piece=None):
    """After a paid call, success or failure (system/COST-RECORD.md). ok: it gave a result, usd counts. Failed but
    started (the provider took the call): it may have been billed, so it counts at its estimate, marked FAILED.
    Refused before it ran: nothing is written. Never raises."""
    if not ok and not started:
        return {"skipped": "refused before it ran: not billed"}
    return record(brand, str(what) + ("" if ok else FAILED), provider, usd, piece=piece)


def paid(brand, usd, what, provider, run, kind="generation", say=print, piece=None):
    """The one gate for a paid call from a script: the brand's cap is asked first (CostError stops it: run() is never
    called), then run() makes the provider call, then the cost is written, success or failure. run() returns the
    result or raises; a failure is written when it may have been billed (may_be_billed()) and raised again. Returns
    (run()'s result, Vetto's answer to the record)."""
    ans = check(brand, usd, kind)
    say("Vetto's check is off (VETTO_COST=off): the cost will wait in ~/.vetto/cost-pending.jsonl" if ans.get("off")
        else f"Vetto: allowed, the brand's month after this call about {ans.get('after_usd')} of {ans.get('cap_usd')} USD")
    try:
        result = run()
    except BaseException as err:
        rec = after(brand, what, provider, usd, ok=False, started=may_be_billed(err), piece=piece)
        say("Vetto: " + (rec["skipped"] if rec.get("skipped") else "the failed call counts at its estimate (it may have been billed)"))
        raise
    rec = after(brand, what, provider, usd, ok=True, piece=piece)
    say("Vetto: cost waits in ~/.vetto/cost-pending.jsonl (run vetto_cost.py flush)" if rec.get("pending")
        else f"Vetto: counted, this month {(rec.get('cost') or {}).get('month_usd', '?')} USD for the brand")
    return result, rec


def flush():
    """Send what waited. Returns (sent, left)."""
    if not os.path.exists(PENDING):
        return 0, 0
    rows = [json.loads(l) for l in open(PENDING) if l.strip()]
    left, sent = [], 0
    for r in rows:
        try:
            _send(r)
            sent += 1
        except CostError as e:
            left.append({**r, "why": str(e)})
    tmp = PENDING + ".tmp"
    with open(tmp, "w") as f:
        f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in left)
    os.replace(tmp, PENDING)
    return sent, len(left)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    x = s.add_parser("check"); x.add_argument("--brand", required=True); x.add_argument("--usd", type=float, required=True)
    x.add_argument("--kind", default="generation", choices=["generation", "ads"])
    x = s.add_parser("record"); x.add_argument("--brand", required=True); x.add_argument("--usd", type=float, required=True)
    x.add_argument("--what", required=True); x.add_argument("--provider", default=""); x.add_argument("--stage")
    x.add_argument("--failed", action="store_true", help="the call failed after the provider took it: counted at its estimate")
    x.add_argument("--piece", help="the piece (pc_...) it was paid for (default VETTO_PIECE)")
    s.add_parser("flush")
    a = p.parse_args()
    try:
        if a.cmd == "check":
            print(json.dumps(check(a.brand, a.usd, a.kind)))
        elif a.cmd == "record":
            ans = record(a.brand, a.what + (FAILED if a.failed else ""), a.provider, a.usd, a.stage, a.piece)
            print(json.dumps(ans))
            if ans.get("pending"):
                print(f"Not in Vetto yet: waits in {PENDING} (run flush later).", file=sys.stderr)
        else:
            sent, left = flush()
            print(f"sent {sent}, still waiting {left}")
            sys.exit(1 if left else 0)
    except CostError as e:
        print(f"STOP: {e}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
