import subprocess, os
FF = '/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg'
OUT = '/Users/dumitrubabara/Downloads/ViralManager/creative/studio/20261130-nine-of-cups-videos/A2-A3'
B = os.path.dirname(os.path.abspath(__file__))
# segment: (input index, start, end, speed); caption: (png, from, to)
VIDS = {
 'A2-confession': dict(
   inputs=[f'{B}/06-slow.mp4', f'{OUT}/screens/A2-screen-emperor.mp4'],
   segs=[(0, 0, 5.0, 1), (1, 7.45, 8.75, 1), (1, 9.95, 12.65, 1), (1, 22.3, 24.3, 1), (0, 5.0, 7.0, 1)],
   caps=[('A2_c1.png', 0, 3), ('A2_c2.png', 3, 5), ('A2_c3card.png', 5, 9), ('A2_c3wishA.png', 9, 11), ('A2_c3wishB.png', 9, 11), ('A2_c4.png', 11, 13)], dur=13),
 'A3-thinking-about-it': dict(
   inputs=[f'{B}/07-open.mp4', f'{OUT}/screens/A3-screen-star.mp4', f'{B}/07-end.mp4'],
   segs=[(0, 0, 4.5, 1), (1, 7.55, 8.55, 1), (1, 9.95, 12.65, 1), (1, 22.7, 24.5, 1), (2, 0, 3.0, 1)],
   caps=[('A3_c1.png', 0, 2.8), ('A3_c2a.png', 2.8, 3.2), ('A3_c2b.png', 3.2, 3.6), ('A3_c2c.png', 3.6, 4.5), ('A3_c3card.png', 4.5, 8.2), ('A3_c3wish.png', 8.2, 10), ('A3_c4.png', 10, 13)], dur=13),
}
for name, v in VIDS.items():
    args = [FF, '-v', 'error', '-y']
    for i in v['inputs']: args += ['-i', i]
    n = len(v['inputs'])
    for c, *_ in v['caps']: args += ['-loop', '1', '-framerate', '24', '-i', f'{B}/{c}']
    args += ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000']
    fc = []
    for k, (src, a, b, sp) in enumerate(v['segs']):
        fc.append(f'[{src}:v]trim=start={a}:end={b},setpts=(PTS-STARTPTS)/{sp},fps=24,scale=1080:1920:flags=lanczos:out_range=tv,setsar=1,format=yuv420p[s{k}]')
    fc.append(''.join(f'[s{k}]' for k in range(len(v['segs']))) + f'concat=n={len(v["segs"])}:v=1:a=0[v0]')
    last = 'v0'
    for j, (c, t0, t1) in enumerate(v['caps']):
        fc.append(f"[{last}][{n + j}:v]overlay=0:0:enable='gte(t,{t0})*lt(t,{t1})':eof_action=pass[v{j + 1}]")
        last = f'v{j + 1}'
    fc.append(f'[{last}]trim=0:{v["dur"]},scale=out_range=tv,format=yuv420p[vout]')
    args += ['-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', f'{n + len(v["caps"])}:a', '-t', str(v['dur']),
             '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', '24',
             '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', f'{OUT}/{name}.mp4']
    subprocess.run(args, check=True)
    print(name, 'ok')
