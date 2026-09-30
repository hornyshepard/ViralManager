from pathlib import Path
import subprocess,json,hashlib
from PIL import Image,ImageDraw,ImageFont
ROOT=Path(__file__).resolve().parents[2]
BASE=Path(__file__).resolve().parent
FONT=ROOT/'production/brand/fonts/BarlowCondensed-Bold.ttf'
def run(args):return subprocess.run(args,check=True,capture_output=True,text=True).stdout
def text(d,lines,ys,size=76,width=924,color='#16100c'):
 f=ImageFont.truetype(str(FONT),size)
 while max(d.textlength(s,font=f) for s in lines)>width:f=ImageFont.truetype(str(FONT),f.size-1)
 for line,y in zip(lines,ys):d.text((540,y),line,font=f,fill=color,anchor='mm')
def audio_hash(p):return run(['ffmpeg','-v','error','-i',str(p),'-map','0:a:0','-c','copy','-f','hash','-hash','sha256','-']).strip()
items=[{'id': '04-picky-friend', 'file': 'feedme-picky-friend.mp4', 'source': '7636111134507928845', 'creator': 'kjr9740', 'title': 'Plain food final boss', 'lines': ['That one friend', 'swiping through Feed Me.'], 'height': 239, 'ys': [88, 170], 'filter': 'scale=1080:1506:flags=lanczos,pad=1080:1920:0:240:color=0x16100c', 'caption': 'The friend who treats every topping like a personal attack.\nFind your kind of food with Feed Me.\n#FeedMe #PickyEater #FoodHumor', 'frames': 435}, {'id': '05-group-chat', 'file': 'feedme-group-chat.mp4', 'source': '7685332341920632072', 'creator': 'idkwhereisyougng', 'title': 'Still hungry. Still scrolling.', 'lines': ['The group chat: food horror stories.', 'Me: still scrolling Feed Me.'], 'height': 289, 'ys': [112, 195], 'filter': 'scale=810:1440:flags=lanczos,pad=1080:1920:135:290:color=0x16100c', 'caption': 'The group chat sent another food horror story. I sent “what are we eating?”\nFeed Me. Stop scrolling. Just eat.\n#FeedMe #GroupChat #FoodHumor', 'frames': 690}]
for item in items:
 out=BASE/item['id'];out.mkdir(exist_ok=True)
 source=ROOT/'production/references'/f'{item["source"]}.mp4'
 layer=Image.new('RGBA',(1080,1920));d=ImageDraw.Draw(layer)
 d.rectangle((0,0,1080,item['height']),fill='#fcf1d4');text(d,item['lines'],item['ys'])
 footer=1750
 d.rectangle((0,footer,1080,1920),fill='#16100c')
 logo=Image.open(ROOT/'production/brand/mascot.png').convert('RGBA');logo.thumbnail((78,78));layer.alpha_composite(logo,(118,footer+24))
 d.text((217,footer+60),'FEED ME',font=ImageFont.truetype(str(FONT),48),fill='#ff5c5c',anchor='lm')
 d.text((217,footer+109),'feedmeplzthanks.com',font=ImageFont.truetype(str(FONT),33),fill='#fcf1d4',anchor='lm')
 layer.save(out/'overlay.png')
 inputs=['-i',str(source),'-i',str(out/'overlay.png')]
 filters=f'[0:v]{item["filter"]},setsar=1[base];[base][1:v]overlay=0:0:format=auto[branded]'
 filters+=';[branded]format=yuv420p[v]'
 video=out/item['file']
 run(['ffmpeg','-y','-v','error',*inputs,'-filter_complex',filters,'-map','[v]','-map','0:a:0','-c:v','libx264','-crf','18','-preset','medium','-r','30','-c:a','copy','-movflags','+faststart',str(video)])
 run(['ffmpeg','-y','-v','error','-ss','1','-i',str(video),'-frames:v','1',str(out/'cover.jpg')])
 run(['ffmpeg','-y','-v','error','-i',str(video),'-vf','fps=1/2,scale=216:384,tile=4x3','-frames:v','1',str(out/'contact-sheet.jpg')])
 run(['ffmpeg','-v','error','-i',str(video),'-f','null','-'])
 probe=json.loads(run(['ffprobe','-v','quiet','-show_streams','-show_format','-of','json',str(video)]))
 v=next(s for s in probe['streams'] if s['codec_type']=='video')
 assert (v['width'],v['height'],v['r_frame_rate'],int(v['nb_frames']))==(1080,1920,'30/1',item['frames'])
 assert audio_hash(source)==audio_hash(video)
 duration=float(probe['format']['duration'])
 manifest={'source':str(source.relative_to(ROOT)),'source_url':f'https://www.tiktok.com/@{item["creator"]}/video/{item["source"]}','source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'output':video.name,'duration':duration,'source_frames_retained':item['frames'],'source_footage':'Full original duration, footage, source captions and audio retained. Scaled without cropping into a vertical Feed Me frame.','hook':item['lines'],'audio':'Original AAC copied unchanged; SHA256 matches.','generation':False,'paid_api_calls':0,'validation':{'full_decode':'passed','dimensions':[1080,1920],'fps':30,'audio_sha256':audio_hash(source)},'rights':'Original third-party footage and audio retained; reuse clearance not verified. Nothing published.'}
 (out/'render.json').write_text(json.dumps(manifest,indent=2)+'\n')
 (out/'caption.txt').write_text(item['caption']+'\nfeedmeplzthanks.com\n\nSource: @'+item['creator']+'\n')
 end=f'00:00:{int(duration):02d},{round((duration%1)*1000):03d}'
 (out/'hook.srt').write_text('1\n00:00:00,000 --> '+end+'\n'+'\n'.join(item['lines'])+'\n')
 (out/'index.html').write_text(f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{item["title"]}</title><style>body{{background:#fcf1d4;color:#16100c;font:18px system-ui;max-width:640px;margin:40px auto;padding:0 24px}}video{{width:100%;max-width:360px;border-radius:12px}}a{{color:inherit}}</style><h1>{item["title"]}</h1><p>Original footage and audio. Feed Me edit. {duration:.1f} seconds.</p><video controls playsinline loop poster="cover.jpg" src="{video.name}"></video><p><a href="{video.name}" download>Download MP4</a> · <a href="caption.txt">Post caption</a></p><p>Source: @{item["creator"]}. Reuse clearance not verified. Nothing published.</p></html>')
 print(item['id'],'validated',duration,flush=True)
