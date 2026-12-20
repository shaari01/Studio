#!/bin/bash
# v4 (request 72): the approved v3 kept as the base (its phone frame, the app around it, the player's waves and Studio's
# music), with: the intro again (intro4.cjs: the new icon, «ستوديو الفنون»), the phone's home screen again (phone4.cjs),
# the guide v9 in the screen (scaled 724x1284 at 178,98 under a rounded mask, so no seam of the old screen shows), and
# the app's speaker in place of the old play triangle (tri_patch.png: the clean spot from v3's frame at 4.4 s, cropped
# 96,1440..292,1630; speaker_layer.png at spk_xy.txt, fading in with the player at 6.15 s).
# Run in the work dir: intro/ phone/ guide9.mp4 mask.png tri_patch.png speaker_layer.png spk_xy.txt
set -e
V3=$1; OUT=$2
read SX SY < spk_xy.txt
ffmpeg -v error -y -i "$V3" -framerate 30 -t 4.3 -i intro/%05d.jpg -framerate 30 -i phone/%05d.jpg -i guide9.mp4 \
 -loop 1 -framerate 30 -t 172.4 -i mask.png -loop 1 -framerate 30 -t 172.4 -i tri_patch.png -loop 1 -framerate 30 -t 172.4 -i speaker_layer.png -filter_complex "
[0:v]trim=start=4.0,setpts=PTS-STARTPTS,format=yuv420p,setsar=1,fps=30[base];
[2:v]tpad=start_duration=0.1:start_mode=clone,format=yuv420p,setsar=1,fps=30[ph];[3:v]format=yuv420p,setsar=1,fps=30[g9];
[ph][g9]xfade=transition=fade:duration=0.4:offset=7.0,scale=724:1284:flags=lanczos,format=rgba[scr0];[4:v]format=gray[mk];[scr0][mk]alphamerge[scr];
[base][scr]overlay=178:98:shortest=1[b1];[b1][5:v]overlay=96:1440[b2];
[6:v]format=rgba,fade=t=in:st=6.15:d=0.35:alpha=1[spk];[b2][spk]overlay=$SX:$SY,format=yuv420p,setsar=1[main];
[1:v]format=yuv420p,setsar=1,fps=30[in];[in][main]xfade=transition=fade:duration=0.3:offset=4.0[v]" \
 -map "[v]" -map 0:a -r 30 -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -tune animation -c:a copy -movflags +faststart "$OUT"
