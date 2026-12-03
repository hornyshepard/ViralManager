"""Per post: frames (hook at 4 fps, body at 1 fps), cut times, contact sheets with timestamps,
loudness per second, Whisper words, Shazam on 3 windows. Free, local.

Usage: <venv>/bin/python -I process.py <study>/<handle>/posts/*
Needs: ffmpeg/ffprobe; a venv with pillow + shazamio (python3 -m venv shz && shz/bin/pip install pillow shazamio);
mlx_whisper (default: the Vetto Video Engine venv; override with WHISPER=/path/to/mlx_whisper).
Writes per post: analysis-input.json, sheet-*-hook.jpg, sheet-*-body-N.jpg, sheet-slides.jpg, frames-*/, transcript-*.json."""
import asyncio, json, re, subprocess, sys, os, glob, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

WHISPER = os.environ.get('WHISPER') or os.path.expanduser('~/Projects/vetto-video-engine/.venv/bin/mlx_whisper')
FONT = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 22)

def run(*a, **k): return subprocess.run(a, capture_output=True, text=True, **k)

def duration(v): return float(run('ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', v).stdout.strip() or 0)

def cuts(v):
    err = run('ffmpeg', '-hide_banner', '-i', v, '-vf', "select='gt(scene,0.28)',showinfo", '-an', '-f', 'null', '-').stderr
    return [round(float(t), 2) for t in re.findall(r'pts_time:([\d.]+)', err)]

def frame(v, t, out, w=300):
    run('ffmpeg', '-y', '-v', 'error', '-ss', f'{t:.2f}', '-i', v, '-frames:v', '1', '-vf', f'scale={w}:-2', out)

def sheet(items, out, cols=6, title=''):
    ims = [(Image.open(f), lab) for f, lab in items if os.path.exists(f)]
    if not ims: return
    w, h = ims[0][0].size; rows = math.ceil(len(ims) / cols)
    S = Image.new('RGB', (cols * w, rows * h + 34), 'white'); d = ImageDraw.Draw(S)
    d.text((8, 4), title, fill='black', font=FONT)
    for i, (im, lab) in enumerate(ims):
        x, y = (i % cols) * w, (i // cols) * h + 34
        S.paste(im.resize((w, h)), (x, y))
        d.rectangle([x, y, x + 8 + 13 * len(lab), y + 28], fill='black'); d.text((x + 4, y + 2), lab, fill='yellow', font=FONT)
    S.save(out, quality=82)

def loudness(v):
    err = run('ffmpeg', '-hide_banner', '-i', v, '-af', 'ebur128=peak=none', '-f', 'null', '-').stderr
    per = {}
    for t, m in re.findall(r't:\s*([\d.]+)\s+TARGET.*?M:\s*(-?[\d.]+)', err):
        s = int(float(t)); per.setdefault(s, []).append(float(m))
    return [round(max(per[s]), 1) for s in sorted(per)]

async def shazam(wavs):
    from shazamio import Shazam
    sh, res = Shazam(), []
    for w in wavs:
        try:
            r = await sh.recognize(w); tr = r.get('track')
            res.append({'window': Path(w).stem, 'title': tr and tr.get('title'), 'artist': tr and tr.get('subtitle'), 'offset': r.get('matches', [{}])[0].get('offset') if r.get('matches') else None})
        except Exception as e: res.append({'window': Path(w).stem, 'error': str(e)[:120]})
    return res

def video(d, v, tag='video'):
    D = duration(v); fr = Path(d) / f'frames-{tag}'; fr.mkdir(exist_ok=True)
    c = cuts(v)
    hook = [round(i * 0.25, 2) for i in range(0, 17) if i * 0.25 < D]
    body = [float(s) for s in range(4, int(D) + 1) if s < D]
    for t in sorted(set(hook + body + [round(x + 0.12, 2) for x in c if x + 0.12 < D])):
        frame(v, t, str(fr / f'{t:07.2f}.jpg'))
    sheet([(str(fr / f'{t:07.2f}.jpg'), f'{t:.2f}s') for t in hook], f'{d}/sheet-{tag}-hook.jpg', 6, f'HOOK 0-4s at 4 fps ({Path(d).name})')
    allb = [(t, f'{t:.0f}s') for t in body] + [(round(x + 0.12, 2), f'CUT {x:.1f}') for x in c]
    allb.sort()
    for i in range(0, len(allb), 24):
        part = allb[i:i + 24]
        sheet([(str(fr / f'{t:07.2f}.jpg'), lab) for t, lab in part], f'{d}/sheet-{tag}-body-{i // 24 + 1}.jpg', 6, f'BODY 1 fps + cuts, part {i // 24 + 1} ({Path(d).name})')
    info = {'duration': round(D, 2), 'cuts': c, 'cuts_per_10s': round(len(c) / max(D, 1) * 10, 2), 'loudness_M_per_s': loudness(v)}
    # audio
    wav = f'{d}/audio-{tag}.wav'; run('ffmpeg', '-y', '-v', 'error', '-i', v, '-ac', '1', '-ar', '16000', wav)
    if os.path.exists(wav) and os.path.getsize(wav) > 2000:
        wins = []
        for name, ss in (('start', 0), ('middle', max(0, D / 2 - 6)), ('end', max(0, D - 12))):
            w = f'{d}/win-{tag}-{name}.wav'; run('ffmpeg', '-y', '-v', 'error', '-ss', str(ss), '-t', '12', '-i', v, '-ac', '1', '-ar', '44100', w); wins.append(w)
        info['shazam'] = asyncio.run(shazam(wins))
        for w in wins: os.remove(w)
        r = run(WHISPER, wav, '--model', 'mlx-community/whisper-large-v3-turbo', '--language', 'en', '--word-timestamps', 'True', '--output-format', 'json', '--output-dir', d, '--output-name', f'transcript-{tag}', '--condition-on-previous-text', 'False')
        tj = f'{d}/transcript-{tag}.json'
        if os.path.exists(tj):
            j = json.load(open(tj)); info['transcript'] = [{'s': round(s['start'], 2), 'e': round(s['end'], 2), 't': s['text'].strip()} for s in j.get('segments', [])]
        os.path.exists(wav) and os.remove(wav)
    return info

def one(d):
    out = {}
    if os.path.exists(f'{d}/video.mp4'): out['video'] = video(d, f'{d}/video.mp4')
    slides = sorted(glob.glob(f'{d}/slide-*.jpg'))
    if slides:
        th = []
        for s in slides:
            im = Image.open(s); im.thumbnail((400, 500)); p = s[:-4] + '.thumb.jpg'; im.save(p); th.append((p, Path(s).stem))
        sheet(th, f'{d}/sheet-slides.jpg', 4, f'SLIDES ({Path(d).name})')
        out['slide_videos'] = {Path(m).stem: video(d, m, Path(m).stem) for m in sorted(glob.glob(f'{d}/slide-*.mp4'))}
    json.dump(out, open(f'{d}/analysis-input.json', 'w'), indent=1)
    print('ok', d, flush=True)

for d in sys.argv[1:]:
    if os.path.exists(f'{d}/analysis-input.json'): continue
    try: one(d)
    except Exception as e: print('FAIL', d, e, flush=True)
