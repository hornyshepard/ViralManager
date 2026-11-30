import subprocess, sys
FF = '/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg'
F = '/Users/dumitrubabara/Downloads/ViralManager/creative/studio/20261126-dansugc-batch10/final-10'
OUT = '/Users/dumitrubabara/Downloads/ViralManager/creative/studio/20261130-nine-of-cups-videos/A2-A3'
B = '/private/tmp/claude-501/-Users-dumitrubabara-Downloads-ViralManager/54c5cfcb-590b-40c0-9b6c-c141ad44c8e0/scratchpad/noc/build'
VIDS = {
 'A2-confession': dict(
   inputs=[f'{F}/08-shopping.mp4', f'{F}/06-dating.mp4', f'{OUT}/screens/A2-screen-justice.mp4'],
   segs=[(0, 0, 3.0, 1), (1, 0, 2.0, 1), (2, 7.7, 9.2, 1), (2, 9.95, 11.35, 1), (2, 16.25, 19.25, 2), (2, 23.1, 24.7, 1), (1, 3.0417, 5.0417, 1)],
   caps=[('A2_c1.png', 0, 3), ('A2_c2.png', 3, 5), ('A2_c3a.png', 5, 9.4), ('A2_c3b.png', 9.4, 11), ('A2_c4.png', 11, 13)], dur=13),
 'A3-thinking-about-it': dict(
   inputs=[f'{B}/08-slow.mp4', f'{OUT}/screens/A3-screen-star.mp4', f'{F}/07-travel.mp4'],
   segs=[(0, 0, 5.0, 1), (1, 7.55, 8.35, 1), (1, 9.9, 11.4, 1), (1, 16.2, 18.9, 2), (1, 22.95, 24.3, 1), (2, 2.0417, 5.0417, 1)],
   caps=[('A3_c1.png', 0, 3), ('A3_c2a.png', 3, 3.6), ('A3_c2b.png', 3.6, 4.2), ('A3_c2c.png', 4.2, 5), ('A3_c3.png', 5, 10), ('A3_c4.png', 10, 13)], dur=13),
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
        fc.append(f"[{last}][{n + j}:v]overlay=0:0:enable='gte(t,{t0})*lt(t,{t1})':shortest=0:eof_action=pass[v{j + 1}]")
        last = f'v{j + 1}'
    fc.append(f'[{last}]trim=0:{v["dur"]},scale=out_range=tv,format=yuv420p[vout]')
    args += ['-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', f'{n + len(v["caps"])}:a', '-t', str(v['dur']),
             '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', '24',
             '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', f'{OUT}/{name}.mp4']
    subprocess.run(args, check=True)
    print(name, 'ok')
