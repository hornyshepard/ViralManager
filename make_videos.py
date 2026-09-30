#!/usr/bin/env python3
"""Create, resume, render, and review a Feed Me video campaign."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path

from video_pipeline.providers import (ROOT, download, reference_videos, runway_balance,
                                       runway_video, save_json, speech)
from video_pipeline.edit import gallery, render_video
from video_pipeline.review import SOURCE_PROMPT, final_prompt, review_video


def parallel(items, action, workers):
    errors=[]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        tasks={pool.submit(action,item):item for item in items}
        for future in as_completed(tasks):
            try:
                future.result()
            except Exception as exc:
                errors.append(str(exc))
                print(f'ERROR: {exc}',flush=True)
    if errors:
        raise RuntimeError(f'{len(errors)} operation(s) failed. Successful assets were retained; rerun to resume.')


def brand_assets(campaign):
    brand=ROOT/'production/brand';brand.mkdir(parents=True,exist_ok=True)
    if not (brand/'mascot.png').exists():download(campaign['brand']['logo_url'],brand/'mascot.png')
    fonts=brand/'fonts';fonts.mkdir(exist_ok=True)
    for name in ['BarlowCondensed-Bold.ttf','BarlowCondensed-SemiBold.ttf','OFL.txt']:
        if not (fonts/name).exists():download('https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/'+name,fonts/name)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['assets','references','generate','voice','render','review','status','all'])
    parser.add_argument('--campaign',type=Path,default=ROOT/'campaign.json')
    parser.add_argument('--output',type=Path,default=ROOT/'production')
    parser.add_argument('--only',help='One video ID from the campaign')
    parser.add_argument('--workers',type=int,default=2)
    parser.add_argument('--analyze-references',action='store_true')
    args=parser.parse_args()
    if not 1<=args.workers<=5:parser.error('--workers must be 1 to 5')
    c=json.loads(args.campaign.read_text());base=args.output.resolve()
    videos=[v for v in c['videos'] if not args.only or v['id']==args.only]
    if not videos:parser.error('--only did not match a video')
    if len({v['id'] for v in c['videos']})!=len(c['videos']):parser.error('Video IDs must be unique')
    for v in videos:
        if not v['id'] or Path(v['id']).name!=v['id'] or v['id'] in {'.','..'}:
            parser.error('Video IDs must be single safe directory names')
    if (c['settings']['width'],c['settings']['height'],c['settings']['fps'])!=(1080,1920,30):
        parser.error('This renderer currently exports 1080x1920 at 30fps')
    commands=['assets','generate','voice','render','review'] if args.command=='all' else [args.command]
    for command in commands:
        if command=='assets':brand_assets(c)
        elif command=='references':
            reference_videos([v['source_url'] for v in videos],base/'references')
            if args.analyze_references:
                refs=list((base/'references').glob('*.mp4'))
                parallel(refs,lambda p: review_video(p,SOURCE_PROMPT,p.with_suffix('.analysis.json'),c['settings']['review_model']),args.workers)
        elif command=='generate':
            # Limit the complete selected campaign, even when some jobs are cached.
            planned=sum(12*v['duration'] for v in videos)
            if planned>c['settings']['max_generation_credits']:
                raise RuntimeError(f'Planned {planned} credits exceeds campaign cap')
            fresh=[v for v in videos if not (base/'assets'/v['id']/'runway.json').exists()]
            pending_cost=sum(12*v['duration'] for v in fresh)
            if pending_cost:
                balance=runway_balance()
                if balance<pending_cost:raise RuntimeError('Insufficient Runway balance')
                print(f'New generations: {len(fresh)}; estimated cost: {pending_cost} credits',flush=True)
            parallel(videos,lambda v:runway_video(v,base/'assets'/v['id']),args.workers)
        elif command=='voice':
            lines=[(v,i,line) for v in videos for i,line in enumerate(v['voice'])]
            parallel(lines,lambda item:speech(item[2]['text'],c['settings']['voice_id'],
                     base/'assets'/item[0]['id']/f'voice-{item[1]:02d}.mp3'),min(args.workers,2))
        elif command=='render':
            brand_assets(c)
            parallel(videos,lambda v:render_video(c,v,base),min(args.workers,2))
            gallery(c,base)
        elif command=='review':
            def review(v):
                report=review_video(base/'exports'/f'{v["id"]}.mp4',final_prompt(v),
                                    base/'reviews'/f'{v["id"]}.json',c['settings']['review_model'])
                print(v['id'],report['method'],report['review'],flush=True)
            parallel(videos,review,args.workers)
        elif command=='status':
            for v in videos:
                a=base/'assets'/v['id'];job=a/'runway.json'
                status=json.loads(job.read_text()).get('status') if job.exists() else 'NOT_SUBMITTED'
                print(v['id'],json.dumps({'generation':status,'footage':(a/'footage.mp4').exists(),
                      'voices':len(list(a.glob('voice-*.mp3'))),'export':(base/'exports'/f'{v["id"]}.mp4').exists(),
                      'review':(base/'reviews'/f'{v["id"]}.json').exists()}))


if __name__=='__main__':
    main()
