"""Render an Apify TikTok dataset as a self-contained HTML report."""

from __future__ import annotations

from datetime import datetime
import html
import json
from urllib.parse import urlparse


def field(item: dict, *paths: str):
    for path in paths:
        if path in item and item[path] is not None:
            return item[path]
        value = item
        for part in path.split("."):
            if not isinstance(value, dict):
                value = None
                break
            value = value.get(part)
        if value is not None:
            return value
    return None


def number(value) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def compact(value: int) -> str:
    if value >= 1_000_000:
        return f"{value / 1_000_000:.1f}m"
    if value >= 10_000:
        return f"{value / 1_000:.0f}k"
    if value >= 1_000:
        return f"{value / 1_000:.1f}k"
    return str(value)


def valid_url(value) -> str:
    if not isinstance(value, str):
        return ""
    parsed = urlparse(value)
    return value if parsed.scheme == "https" and parsed.netloc else ""


def video_id(item: dict) -> str:
    value = str(field(item, "id") or "")
    if value.isdigit():
        return value
    url = str(field(item, "webVideoUrl") or "")
    candidate = url.split("/video/")[-1].split("?")[0]
    return candidate if candidate.isdigit() else ""


def rank(item: dict) -> float:
    views = number(field(item, "playCount", "stats.playCount"))
    likes = number(field(item, "diggCount", "stats.diggCount"))
    shares = number(field(item, "shareCount", "stats.shareCount"))
    saves = number(field(item, "collectCount", "stats.collectCount"))
    duration = number(field(item, "videoMeta.duration"))
    if not views:
        return 0
    # A high share rate matters more for a meme template; small samples are dampened.
    score = (likes + 3 * shares + 2 * saves) / views * min(1, views / 10_000)
    if 0 < duration <= 30:
        score *= 1.1
    return round(score * 100, 2)


def render_gallery(payload: dict) -> str:
    items = [item for item in payload.get("items", []) if isinstance(item, dict)]
    errors = [item for item in items if item.get("errorCode")]
    unique = {}
    for item in items:
        if not item.get("errorCode"):
            unique.setdefault(str(item.get("id") or item.get("webVideoUrl") or id(item)), item)
    videos = sorted(unique.values(), key=rank, reverse=True)
    collected = str(payload.get("collected_at", ""))[:16].replace("T", " ")
    tags = ", ".join("#" + str(tag) for tag in payload.get("input", {}).get("hashtags", []))
    cards = []
    for position, item in enumerate(videos, 1):
        views = number(field(item, "playCount", "stats.playCount"))
        likes = number(field(item, "diggCount", "stats.diggCount"))
        shares = number(field(item, "shareCount", "stats.shareCount"))
        comments = number(field(item, "commentCount", "stats.commentCount"))
        saves = number(field(item, "collectCount", "stats.collectCount"))
        duration = number(field(item, "videoMeta.duration"))
        author = str(field(item, "authorMeta.name", "authorMeta.nickName", "author.uniqueId") or "Unknown creator")
        caption = str(field(item, "text", "desc") or "No caption")
        url = valid_url(field(item, "webVideoUrl"))
        cover = valid_url(field(item, "videoMeta.coverUrl", "videoMeta.originCover", "videoMeta.dynamicCover", "video.cover"))
        vid = video_id(item)
        published = str(field(item, "createTimeISO") or "")[:10]
        engagement = (likes + comments + shares + saves) / views * 100 if views else 0
        raw = html.escape(json.dumps(item, ensure_ascii=False, indent=2))
        escaped = lambda value: html.escape(str(value), quote=True)
        poster = f'<img src="{escaped(cover)}" alt="Video cover" loading="lazy">' if cover else '<span class="no-cover">Preview unavailable</span>'
        play = f'<button class="play" type="button" data-video-id="{vid}" aria-label="Play video from {escaped(author)}">▶ Play video</button>' if vid else ""
        link = f'<a href="{escaped(url)}" target="_blank" rel="noopener noreferrer">Open on TikTok ↗</a>' if url else ""
        cards.append(f'''<article class="video" data-views="{views}" data-shares="{shares}" data-score="{rank(item)}" data-search="{escaped((author + ' ' + caption).lower())}">
          <div class="media">{poster}{play}</div>
          <div class="content">
            <div class="eyebrow"><span>#{position:02d}</span><span>Template score {rank(item):.2f}</span></div>
            <h2>{escaped(caption)}</h2>
            <p class="byline">@{escaped(author)} · {escaped(published or 'Date unknown')} · {duration or '?'}s</p>
            <div class="metrics">
              <div><strong>{compact(views)}</strong><span>Views</span></div>
              <div><strong>{compact(likes)}</strong><span>Likes</span></div>
              <div><strong>{compact(shares)}</strong><span>Shares</span></div>
              <div><strong>{compact(saves)}</strong><span>Saves</span></div>
              <div><strong>{compact(comments)}</strong><span>Comments</span></div>
              <div><strong>{engagement:.1f}%</strong><span>Engagement</span></div>
            </div>
            <div class="actions">{link}<details><summary>All scraped data</summary><pre>{raw}</pre></details></div>
          </div>
        </article>''')
    error_note = f'<p class="error-note">{len(errors)} scraper error item(s) were excluded from the video list. They remain in food_memes.json.</p>' if errors else ""
    dataset_id = html.escape(str(payload.get("dataset_id", "")), quote=True)
    dataset_link = f'<a href="https://console.apify.com/storage/datasets/{dataset_id}" target="_blank" rel="noopener noreferrer">Apify dataset ↗</a>' if dataset_id else ""
    return TEMPLATE.replace("{{COUNT}}", str(len(videos))).replace("{{TAGS}}", html.escape(tags)).replace("{{DATE}}", html.escape(collected)).replace("{{DATASET}}", dataset_link).replace("{{ERRORS}}", error_note).replace("{{CARDS}}", "\n".join(cards))


TEMPLATE = '''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Food meme template finder</title>
<style>
:root{font-family:Inter,ui-sans-serif,system-ui,sans-serif;color:oklch(22% .025 55);background:oklch(97% .015 75)}
*{box-sizing:border-box}body{margin:0}button,select,input{font:inherit}a{color:inherit}header{padding:46px max(5vw,20px) 34px;border-bottom:1px solid oklch(85% .025 75)}
.kicker{font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:oklch(49% .13 33)}h1{font-family:Georgia,serif;font-size:clamp(42px,6vw,84px);line-height:.96;letter-spacing:-.055em;margin:15px 0 20px;max-width:850px}header p{max-width:650px;line-height:1.55;color:oklch(42% .025 55);margin:0}.meta{display:flex;gap:18px;flex-wrap:wrap;margin-top:24px;font-size:13px;color:oklch(40% .025 55)}.meta strong{color:oklch(22% .025 55)}
main{padding:28px max(5vw,20px) 80px}.tools{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:22px}.tools input,.tools select{border:1px solid oklch(80% .02 75);border-radius:8px;background:oklch(99% .005 75);padding:10px 12px;color:inherit}.tools input{min-width:min(320px,100%);flex:1}.tools label{font-size:13px;font-weight:700}.count{margin-left:auto;color:oklch(47% .025 55);font-size:13px}.video{display:grid;grid-template-columns:minmax(180px,240px) minmax(0,1fr);gap:26px;padding:25px 0;border-top:1px solid oklch(85% .025 75);max-width:1150px}.video[hidden]{display:none}.media{position:relative;aspect-ratio:9/16;max-height:370px;border-radius:12px;overflow:hidden;background:oklch(26% .035 55);display:flex;align-items:center;justify-content:center;color:oklch(92% .01 75)}.media img{width:100%;height:100%;object-fit:cover}.play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border:0;border-radius:100px;background:oklch(97% .015 75);color:oklch(22% .025 55);padding:13px 18px;cursor:pointer;white-space:nowrap;font-weight:800;box-shadow:0 8px 30px #0006}.media iframe{width:100%;height:100%;border:0}.content{min-width:0}.eyebrow{display:flex;justify-content:space-between;gap:15px;color:oklch(48% .13 33);font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.09em}.content h2{font-family:Georgia,serif;font-size:clamp(22px,2.6vw,34px);font-weight:500;line-height:1.15;letter-spacing:-.025em;max-width:720px;margin:14px 0;overflow-wrap:anywhere}.byline{color:oklch(48% .025 55);font-size:13px;margin:0 0 22px}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 12px;padding:17px 0;border-block:1px solid oklch(87% .02 75);max-width:600px}.metrics div{display:flex;flex-direction:column;gap:3px}.metrics strong{font-size:20px;letter-spacing:-.04em}.metrics span{font-size:11px;color:oklch(50% .025 55);text-transform:uppercase;letter-spacing:.07em}.actions{display:flex;align-items:flex-start;gap:20px;flex-wrap:wrap;margin-top:16px;font-size:13px;font-weight:700}.actions a{color:oklch(44% .15 33)}details{min-width:0;max-width:100%}summary{cursor:pointer}pre{overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;line-height:1.45;font-weight:400;background:oklch(93% .012 75);padding:16px;border-radius:8px;max-height:400px;max-width:min(650px,70vw)}.error-note{color:oklch(45% .11 30)}.empty{display:none;color:oklch(47% .025 55)}footer{padding:22px max(5vw,20px);font-size:12px;color:oklch(48% .025 55);border-top:1px solid oklch(85% .025 75)}
@media(max-width:660px){header{padding-top:32px}.video{grid-template-columns:100px minmax(0,1fr);gap:14px}.media{max-height:190px}.play{font-size:0;padding:10px 12px}.play::after{content:'▶';font-size:16px}.content h2{font-size:20px}.metrics{grid-template-columns:repeat(3,1fr);gap:10px}.metrics strong{font-size:16px}.byline{line-height:1.5}.count{width:100%;margin-left:0}pre{max-width:70vw}}
</style>
</head>
<body>
<header><div class="kicker">ViralManager / Research board</div><h1>Food meme templates</h1><p>Browse food videos for formats you can remake. Play a clip, compare its reach and engagement, then open the original for context.</p><div class="meta"><span><strong>{{COUNT}}</strong> videos</span><span>{{TAGS}}</span><span>Collected {{DATE}} UTC</span><span>{{DATASET}}</span></div></header>
<main><div class="tools"><label for="search">Find a format</label><input id="search" type="search" placeholder="Search caption or creator"><label for="sort">Sort</label><select id="sort"><option value="score">Template score</option><option value="views">Most views</option><option value="shares">Most shares</option></select><span class="count" id="count"></span></div>{{ERRORS}}<div id="videos">{{CARDS}}</div><p id="empty" class="empty">No matching videos.</p></main>
<footer>Template score = (likes + 3 × shares + 2 × saves) ÷ views, with a small-sample adjustment and a 10% boost for clips up to 30 seconds. Metrics are snapshots from Apify, not live counts. Video playback depends on TikTok embed availability.</footer>
<script>
const list=document.getElementById('videos'), cards=[...list.querySelectorAll('.video')], search=document.getElementById('search'), sort=document.getElementById('sort'), count=document.getElementById('count');
function update(){const query=search.value.trim().toLowerCase();cards.sort((a,b)=>Number(b.dataset[sort.value])-Number(a.dataset[sort.value])).forEach(card=>{card.hidden=!card.dataset.search.includes(query);list.append(card)});const visible=cards.filter(card=>!card.hidden).length;count.textContent=`Showing ${visible} of ${cards.length}`;document.getElementById('empty').style.display=visible?'none':'block'}
search.addEventListener('input',update);sort.addEventListener('change',update);update();
document.querySelectorAll('.play').forEach(button=>button.addEventListener('click',()=>{const id=button.dataset.videoId;const frame=document.createElement('iframe');frame.src=`https://www.tiktok.com/embed/v2/${id}`;frame.title='TikTok video';frame.allow='autoplay; encrypted-media; picture-in-picture';frame.allowFullscreen=true;frame.loading='lazy';button.parentElement.replaceChildren(frame)}));
</script>
</body></html>'''
