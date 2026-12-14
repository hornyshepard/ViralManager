#!/usr/bin/env python3
"""Saves a piece made by a skill into Vetto (phase 4 B, VETTO.md sections 8 and 11: what is not saved in Vetto does not
exist). The same calls as the Vetto MCP's vetto_new_piece, vetto_piece_state, vetto_piece_files and vetto_pieces, on the
brand API (POST /api/v1/pieces, /pieces/:id/state, /pieces/:id/files; GET /pieces). The cost of a piece goes through
vetto_cost.py with its piece (record(..., piece=...)): one cost record, counted under the brand's cap once.

A piece is one unit of a batch (its record only: the files stay on the person's computer): kind (video, static, carousel, story, page), where it was made
(made_in: claude, figma, engine, hand; made_with: the skill), links to its files (a path on a Mac is fine: the file stays
where it is), and its state, in Vetto's words: script_written, reference_found, sent_to_generation, generated,
approved (the person's yes, with their words), posted, boosted, measured_24h / 48h / 7d.

Saving never stops the work: with no brand, no key or no Vetto, it says plainly that the piece is NOT saved and gives
the one command that saves it later. Standard library only; the settings are vetto_cost.py's (VETTO_URL, VETTO_KEYS,
from the environment or its settings file).

  vetto_piece.py new   --brand SLUG --kind static --made-with brand-design [--made-in figma]
                       [--batch ID|CODE | --subject "..." [--batch-code CODE] [--level TOF|MOF|BOF]]
                       [--script TEXT|@file] [--reference URL] [--file URL ...] [--state STATE [--words "..."]]
  vetto_piece.py state --brand SLUG --piece pc_... --to generated [--file URL ...] [--words "..."] [--reason "..."] [--said-by person|agent]
  vetto_piece.py files --brand SLUG --piece pc_... --file URL [--file URL ...] [--role final|reference|source|other]
  vetto_piece.py cost  --brand SLUG --piece pc_... --usd 0.15 --what "..." [--provider cloudflare]
  vetto_piece.py show  --brand SLUG [--piece pc_... | --batch ID|CODE]

Exit codes: 0 saved (or shown), 3 NOT saved (the message says why and how to save it).
"""
import argparse, json, os, sys, urllib.error, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vetto_cost  # noqa: E402  (settings, keys, and the one cost record)

STATES = ["script_written", "reference_found", "sent_to_generation", "generated", "approved", "posted", "boosted",
          "measured_24h", "measured_48h", "measured_7d"]
KINDS = ["video", "static", "carousel", "story", "page"]
MADE_IN = ["claude", "figma", "engine", "hand"]
ROLES = ["final", "reference", "source", "other"]
SELF = f"python3 {os.path.abspath(__file__)}"   # the command that saves later, wherever this file lives


class NotSaved(Exception):
    """Vetto did not take the piece (no brand, no key, Vetto unreachable, or it refused): the message says why."""


def _brand(brand):
    return brand or os.environ.get("VETTO_BRAND") or None


def _call(brand, method, path, body=None, skill=None):
    s = vetto_cost.settings()
    url = s.get("VETTO_URL", "").rstrip("/")
    if not brand:
        raise NotSaved("no brand was named (--brand SLUG, or VETTO_BRAND)")
    if not url:
        raise NotSaved("VETTO_URL is not set (the environment, or the settings file vetto_cost.py reads)")
    try:
        key = vetto_cost._key(s, brand)
    except vetto_cost.CostError as e:
        raise NotSaved(str(e))
    headers = {"authorization": f"Bearer {key}", "accept": "application/json", "user-agent": "vetto-piece/1",
               "x-vetto-client": "script"}
    if skill:
        headers["x-vetto-skill"] = "".join(ch for ch in str(skill) if ch.isalnum() or ch in "_.:-")[:60]
    if body is not None:
        headers["content-type"] = "application/json"
    if s.get("CF_ACCESS_CLIENT_ID"):
        headers["CF-Access-Client-Id"] = s["CF_ACCESS_CLIENT_ID"]
        headers["CF-Access-Client-Secret"] = s.get("CF_ACCESS_CLIENT_SECRET", "")
    req = urllib.request.Request(f"{url}/api/v1{path}", method=method, headers=headers,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode("utf-8", "replace")).get("error")
        except ValueError:
            msg = None
        raise NotSaved(f"Vetto answered {e.code}: {msg or 'no reason given'}")
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
        raise NotSaved(f"Vetto could not be reached at {url}: {e}")


def link(path_or_url):
    """A file's link for Vetto: a URL as it is, a local path made absolute (the file stays on this Mac)."""
    s = str(path_or_url)
    if "://" in s or s.startswith(("figma:", "mailto:")):
        return s
    return os.path.abspath(os.path.expanduser(s))


def files_of(items, role="final"):
    out = []
    for f in items or []:
        if isinstance(f, dict):
            out.append({**f, "url": link(f["url"]), "role": f.get("role") or role})
        else:
            out.append({"url": link(f), "role": role})
    return out


def say_not_saved(why, how, out=sys.stderr):
    """The one plain line when a piece is not saved: never silent."""
    print(f"NOT SAVED IN VETTO: {why}. The piece exists only here until it is saved. To save it: {how}", file=out)


def new(brand, kind, made_with, *, made_in="claude", batch=None, subject=None, batch_code=None, level=None,
        script=None, reference=None, files=None, state=None, words=None, said_by=None, how=None):
    """A new piece in Vetto. Returns the piece (dict) or None when it is not saved (said plainly on stderr)."""
    brand = _brand(brand)
    body = {"kind": kind, "made_in": made_in, "made_with": made_with}
    if batch not in (None, ""):
        body["batch"] = str(batch)
    else:
        body["subject"] = (subject or made_with or "pieces")[:120]
        if batch_code:
            body["batch_code"] = batch_code
        if level:
            body["level"] = level
    for k, v in (("script", script), ("reference", reference), ("state", state), ("words", words), ("said_by", said_by)):
        if v:
            body[k] = v
    if files:
        body["files"] = files_of(files)
    try:
        return _call(brand, "POST", "/pieces", body, skill=made_with)["piece"]
    except NotSaved as e:
        say_not_saved(e, how or f"{SELF} new --brand SLUG --kind {kind} "
                      f"--made-with {made_with} --subject \"...\" (or the MCP tool vetto_new_piece)")
        return None


def move(brand, piece, to, *, words=None, reason=None, said_by=None, files=None, skill=None):
    """Moves a piece to a state, after linking new files. Returns the piece or None (said plainly). Only a person
    approves: approved with said_by "person" passes on the person's own words, quoted; without it Vetto keeps it as a
    proposal and the piece stays where it is (said on stderr)."""
    brand = _brand(brand)
    how = (f"{SELF} state --brand {brand or 'SLUG'} --piece {piece} --to {to}"
           " (or the MCP tool vetto_piece_state)")
    if not piece:
        say_not_saved(f"this work has no piece in Vetto, so it cannot move to {to}", "save the piece first "
                      "(vetto_piece.py new, or the MCP tool vetto_new_piece), then move it")
        return None
    try:
        if files:
            _call(brand, "POST", f"/pieces/{urllib.parse.quote(piece)}/files", {"files": files_of(files)}, skill=skill)
        body = {"state": to}
        if words:
            body["words"] = words
        if reason:
            body["reason"] = reason
        if said_by:
            body["said_by"] = said_by
        ans = _call(brand, "POST", f"/pieces/{urllib.parse.quote(piece)}/state", body, skill=skill)
        if ans.get("proposed"):
            print(f"PROPOSED, NOT APPROVED: {ans.get('note') or 'only a person approves a piece'}", file=sys.stderr)
        return ans["piece"]
    except NotSaved as e:
        say_not_saved(e, how)
        return None


def add_files(brand, piece, files, role="final", skill=None):
    brand = _brand(brand)
    try:
        return _call(brand, "POST", f"/pieces/{urllib.parse.quote(piece)}/files", {"files": files_of(files, role)},
                     skill=skill)["piece"]
    except NotSaved as e:
        say_not_saved(e, f"{SELF} files --brand {brand or 'SLUG'} --piece {piece} "
                      "--file PATH (or the MCP tool vetto_piece_files)")
        return None


def show(brand, piece=None, batch=None):
    brand = _brand(brand)
    if piece:
        return _call(brand, "GET", f"/pieces/{urllib.parse.quote(piece)}")["piece"]
    q = f"?batch={urllib.parse.quote(str(batch))}" if batch else ""
    return _call(brand, "GET", f"/pieces{q}")


def state_line(p):
    """One plain line for the person: the piece's code, its state and its cost."""
    if not p:
        return "not saved in Vetto"
    return (f"piece {p.get('code')} ({p.get('id')}) in batch {(p.get('batch') or {}).get('code') or (p.get('batch') or {}).get('id')}: "
            f"{p.get('state_label') or p.get('state')}, {p.get('cost_usd', 0)} USD")


def _text(v):
    if v and v.startswith("@"):
        return open(v[1:], encoding="utf-8").read()
    return v


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)

    def brand(x):
        x.add_argument("--brand", default=os.environ.get("VETTO_BRAND"), help="the brand's slug in Vetto (default: VETTO_BRAND)")

    x = s.add_parser("new"); brand(x)
    x.add_argument("--kind", required=True, choices=KINDS); x.add_argument("--made-with", required=True)
    x.add_argument("--made-in", default="claude", choices=MADE_IN)
    x.add_argument("--batch"); x.add_argument("--subject"); x.add_argument("--batch-code"); x.add_argument("--level")
    x.add_argument("--script"); x.add_argument("--reference"); x.add_argument("--file", action="append", default=[])
    x.add_argument("--state", choices=STATES); x.add_argument("--words")
    x.add_argument("--said-by", choices=["person", "agent"], help="whose words: person only for the person's own yes, quoted")
    x = s.add_parser("state"); brand(x)
    x.add_argument("--piece", required=True); x.add_argument("--to", required=True, choices=STATES)
    x.add_argument("--file", action="append", default=[]); x.add_argument("--words"); x.add_argument("--reason")
    x.add_argument("--said-by", choices=["person", "agent"], help="whose words: person only for the person's own yes, quoted")
    x = s.add_parser("files"); brand(x)
    x.add_argument("--piece", required=True); x.add_argument("--file", action="append", required=True)
    x.add_argument("--role", default="final", choices=ROLES)
    x = s.add_parser("cost"); brand(x)
    x.add_argument("--piece", required=True); x.add_argument("--usd", type=float, required=True)
    x.add_argument("--what", required=True); x.add_argument("--provider", default="")
    x = s.add_parser("show"); brand(x)
    x.add_argument("--piece"); x.add_argument("--batch")
    a = p.parse_args()

    if a.cmd == "new":
        piece = new(a.brand, a.kind, a.made_with, made_in=a.made_in, batch=a.batch, subject=a.subject,
                    batch_code=a.batch_code, level=a.level, script=_text(a.script), reference=a.reference,
                    files=a.file, state=a.state, words=a.words, said_by=a.said_by)
    elif a.cmd == "state":
        piece = move(a.brand, a.piece, a.to, words=a.words, reason=a.reason, said_by=a.said_by, files=a.file)
    elif a.cmd == "files":
        piece = add_files(a.brand, a.piece, a.file, a.role)
    elif a.cmd == "cost":
        ans = vetto_cost.record(a.brand, a.what, a.provider, a.usd, piece=a.piece)
        print(json.dumps(ans, ensure_ascii=False))
        if ans.get("pending"):
            print(f"NOT SAVED IN VETTO yet: the cost waits in {vetto_cost.PENDING} (run vetto_cost.py flush).", file=sys.stderr)
            sys.exit(3)
        return
    else:
        try:
            print(json.dumps(show(a.brand, a.piece, a.batch), indent=2, ensure_ascii=False))
        except NotSaved as e:
            print(f"Vetto: {e}", file=sys.stderr)
            sys.exit(3)
        return
    if piece is None:
        sys.exit(3)
    print(json.dumps(piece, indent=2, ensure_ascii=False))
    print(state_line(piece), file=sys.stderr)


if __name__ == "__main__":
    main()
