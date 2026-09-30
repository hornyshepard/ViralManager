from pathlib import Path
import subprocess, json, hashlib, html
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parents[3]
OUT=Path(__file__).resolve().parent
SOURCE=ROOT/'production/references/7667296313700044054.mp4'
FONT=ROOT/'production/brand/fonts/BarlowCondensed-Bold.ttf'
def run(args):
    return subprocess.run(args,check=True,capture_output=True,text=True).stdout
layer=Image.new('RGBA',(1080,1920))
d=ImageDraw.Draw(layer)
d.rectangle((0,0,1080,387),fill='#fcf1d4')
font=ImageFont.truetype(str(FONT),76)
lines=['When I’m so full I can barely breathe…','but Feed Me suggests dessert.']
# Fit the full premise within mobile-safe margins.
while max(d.textlength(s,font=font) for s in lines)>924:
    font=ImageFont.truetype(str(FONT),font.size-1)
for y,line in zip([157,238],lines):
    d.text((540,y),line,font=font,fill='#16100c',anchor='mm')
d.rectangle((0,1690,1080,1920),fill='#16100c')
logo=Image.open(ROOT/'production/brand/mascot.png').convert('RGBA')
logo.thumbnail((78,78))
layer.alpha_composite(logo,(118,1730))
d.text((217,1768),'FEED ME',font=ImageFont.truetype(str(FONT),48),fill='#ff5c5c',anchor='lm')
d.text((217,1817),'feedmeplzthanks.com',font=ImageFont.truetype(str(FONT),33),fill='#fcf1d4',anchor='lm')
layer.save(OUT/'overlay.png')
output=OUT/'feedme-dessert.mp4'
run(['ffmpeg','-y','-v','error','-i',str(SOURCE),'-i',str(OUT/'overlay.png'),'-filter_complex','[0:v]scale=-2:1920:flags=lanczos,pad=1080:1920:(ow-iw)/2:0:black,setsar=1[base];[base][1:v]overlay=0:0:format=auto,format=yuv420p[v]','-map','[v]','-map','0:a:0','-c:v','libx264','-crf','18','-preset','medium','-r','30','-c:a','copy','-movflags','+faststart',str(output)])
run(['ffmpeg','-y','-v','error','-ss','1','-i',str(output),'-frames:v','1',str(OUT/'cover.jpg')])
run(['ffmpeg','-y','-v','error','-i',str(output),'-vf','fps=1,scale=270:480,tile=3x2','-frames:v','1',str(OUT/'contact-sheet.jpg')])
run(['ffmpeg','-v','error','-i',str(output),'-f','null','-'])
probe=json.loads(run(['ffprobe','-v','quiet','-show_streams','-show_format','-of','json',str(output)]))
v=next(s for s in probe['streams'] if s['codec_type']=='video')
assert (v['width'],v['height'],v['r_frame_rate'])==(1080,1920,'30/1')
assert v['nb_frames']=='184'
def audio_hash(path):
    return run(['ffmpeg','-v','error','-i',str(path),'-map','0:a:0','-c','copy','-f','hash','-hash','sha256','-']).strip()
assert audio_hash(SOURCE)==audio_hash(output)
manifest={'source':str(SOURCE.relative_to(ROOT)),'source_url':'https://www.tiktok.com/@official.tom.lizard/video/7667296313700044054','source_sha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'output':output.name,'duration':float(probe['format']['duration']),'source_frames_retained':184,'source_footage':'Full duration, uncropped, scaled from 576x1042; existing caption and black footer replaced locally.','audio':'Original AAC stream copied unchanged; matching SHA256 verified.','hook':' '.join(lines),'generation':False,'paid_api_calls':0,'validation':{'full_decode':'passed','dimensions':[1080,1920],'fps':30,'original_audio_hash':audio_hash(SOURCE)},'brand_source':'https://feedmeplzthanks.com/','rights':'Source creator footage and music retained. Reuse clearance not verified; nothing published.'}
(OUT/'render.json').write_text(json.dumps(manifest,indent=2)+'\n')
(OUT/'caption.txt').write_text('Full? Yes. Too full for dessert? Never. 🍰\nFeed Me. Stop scrolling. Just eat.\nfeedmeplzthanks.com\n#FeedMe #Dessert #FoodHumor\n\nSource: @official.tom.lizard\n')
(OUT/'hook.srt').write_text('1\n00:00:00,000 --> 00:00:06,133\nWhen I’m so full I can barely breathe…\nbut Feed Me suggests dessert.\n')
(OUT/'index.html').write_text('''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Feed Me · Dessert remix</title><style>body{background:#fcf1d4;color:#16100c;font:18px system-ui;max-width:640px;margin:40px auto;padding:0 24px}video{width:100%;max-width:360px;border-radius:12px}a{color:inherit}</style><h1>Room for dessert.</h1><p>Original reaction. Feed Me hook. 6.1 seconds.</p><video controls playsinline loop poster="cover.jpg" src="feedme-dessert.mp4"></video><p><a href="feedme-dessert.mp4" download>Download MP4</a> · <a href="caption.txt">Post caption</a></p><p>Full source animation and original music retained. Source: @official.tom.lizard. Reuse clearance not verified. Nothing published.</p></html>''')
print(json.dumps(manifest,indent=2))
