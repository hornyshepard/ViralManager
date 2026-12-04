#!/usr/bin/env python3
"""List project pages the library has not read yet, newest first, per source.

Stdlib only. One small request per source (a sitemap, a markdown list, a home page),
never a crawl. Prints JSON: {source: [{url, title, date}]}, minus the URLs already in
the library (feed.py seen).

  sources.py                 all sources, 8 candidates each
  sources.py --only verve    one source
  sources.py --limit 20
"""
import argparse
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
HERE = Path(__file__).resolve().parent


def get(url, accept="text/html"):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def sitemap(url, keep):
    xml = get(url, "application/xml")
    out = []
    for block in re.findall(r"<url>(.*?)</url>", xml, re.S):
        loc = re.search(r"<loc>\s*([^<\s]+)\s*</loc>", block)
        mod = re.search(r"<lastmod>\s*([^<\s]+)\s*</lastmod>", block)
        if loc and keep(loc.group(1)):
            out.append({"url": loc.group(1), "title": loc.group(1).rstrip("/").rsplit("/", 1)[-1].replace("-", " "),
                        "date": mod.group(1)[:10] if mod else ""})
    out.sort(key=lambda x: x["date"], reverse=True)
    return out


def verve():
    return sitemap("https://verveagency.com/sitemap.xml",
                   lambda u: re.match(r"https://verveagency\.com/work/[^/]+/?$", u) is not None)


def horizonx():
    # Paid marketplace: only the free public preview pages of brand identity packs.
    return sitemap("https://horizonx.so/sitemap-products-branding.xml", lambda u: "/explore/" in u)


def designeer():
    md = get("https://designeer.xyz/finds.md", "text/markdown")
    return [{"url": u, "title": f"{who}: {cap.strip()}", "date": ""}
            for who, u, cap in re.findall(r"- \[Find by ([^\]]+)\]\((https://designeer\.xyz/finds/[^)]+)\)\s*-\s*(.*)", md)]


def logosystem():
    # The home page carries the catalogue; records with newRank are the latest additions.
    page = get("https://logosystem.co/").replace('\\"', '"')
    out = []
    for m in re.finditer(r'"newRank":(\d+)', page):
        back = page[max(0, m.start() - 6000):m.start()]
        slug = re.findall(r'"slug":"([^"]+)"', back)
        name = re.findall(r'"name":"([^"]+)"', back)
        author = re.findall(r'"author":"([^"]*)"', back)
        if slug:
            out.append({"url": f"https://logosystem.co/logo/{slug[-1]}",
                        "title": f"{name[-1] if name else slug[-1]} by {author[-1] if author else '?'}",
                        "rank": int(m.group(1)), "date": ""})
    seen, uniq = set(), []
    for x in sorted(out, key=lambda x: x["rank"]):
        if x["url"] not in seen:
            seen.add(x["url"]); uniq.append(x)
    return uniq


SOURCES = {"verve": verve, "logosystem": logosystem, "designeer": designeer, "horizonx": horizonx}


def unseen(urls):
    if not urls:
        return set()
    r = subprocess.run([sys.executable, "-I", str(HERE / "feed.py"), "seen", *urls], capture_output=True, text=True)
    return set(r.stdout.split())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=list(SOURCES))
    ap.add_argument("--limit", type=int, default=8)
    a = ap.parse_args()
    result = {}
    for name, fn in SOURCES.items():
        if a.only and name != a.only:
            continue
        try:
            items = fn()
        except Exception as e:  # a site down is a note, not a failure of the run
            result[name] = {"error": f"{type(e).__name__}: {e}"}
            continue
        new = unseen([x["url"] for x in items])
        result[name] = [x for x in items if x["url"] in new][: a.limit]
    print(json.dumps(result, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
