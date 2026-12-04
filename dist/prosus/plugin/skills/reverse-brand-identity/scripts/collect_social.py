#!/usr/bin/env python3
"""Static pieces from a brand's public social profile (yt-dlp), registered in the manifest. No video is downloaded.

  collect_social.py <B> --url https://www.tiktok.com/@brand --source tiktok [--max 80] [--owner brand]

- Photo posts: the cover picture is kept as an image (tag format:post). yt-dlp does not give the other slides of a
  carousel: get those from Spyglass (getMedia) and add them with manifest.py add --meta-json.
- Video posts: only the caption is kept, as kind=text (tag video-caption), for reverse-brand-identity's words part. Video is not
  visual evidence in this skill; the video skills cover it.
Captions, dates and view counts come from yt-dlp's .info.json. Instagram often refuses anonymous access: then use
Spyglass.
"""
import argparse, glob, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
p = argparse.ArgumentParser()
p.add_argument('B'); p.add_argument('--url', required=True); p.add_argument('--source', required=True)
p.add_argument('--max', type=int, default=80); p.add_argument('--owner', default='brand')
a = p.parse_args()
raw = os.path.join(a.B, 'corpus', 'raw', a.source)
os.makedirs(raw, exist_ok=True)
cmd = ['yt-dlp', '--ignore-errors', '--skip-download', '--write-info-json', '--write-thumbnail', '--convert-thumbnails', 'jpg',
       '--playlist-end', str(a.max), '-o', os.path.join(raw, '%(upload_date)s-%(id)s.%(ext)s'), a.url]
print(' '.join(cmd))
subprocess.run(cmd, stdout=subprocess.DEVNULL)
photos, captions = [], []
for info in sorted(glob.glob(os.path.join(raw, '*.info.json'))):
    try:
        j = json.load(open(info))
    except Exception:
        continue
    if j.get('_type') == 'playlist':
        continue
    base = info[:-len('.info.json')]
    fmts = j.get('formats') or []
    is_video = any((f.get('vcodec') or 'none') != 'none' for f in fmts)
    if not is_video and os.path.exists(base + '.jpg'):
        photos.append(base + '.jpg')
    elif j.get('description') or j.get('title'):
        with open(base + '.txt', 'w') as fh:
            fh.write(j.get('description') or j.get('title'))
        captions.append(base + '.txt')
if not photos and not captions:
    sys.exit(f'yt-dlp got nothing from {a.url}. Use Spyglass getMedia and manifest.py add --meta-json.')
M = os.path.join(HERE, 'manifest.py')
if photos:
    subprocess.run([sys.executable, M, 'add', a.B, *photos, '--source', a.source, '--channel', a.source, '--owner', a.owner,
                    '--tag', 'format:post', '--tag', 'cover-only'], check=True)
if captions:
    subprocess.run([sys.executable, M, 'add', a.B, *captions, '--source', a.source, '--channel', a.source, '--owner', a.owner,
                    '--kind', 'text', '--tag', 'video-caption'], check=True)
print(f'{len(photos)} photo posts (cover picture only: get the other slides from Spyglass), {len(captions)} video captions kept as text')
