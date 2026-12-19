#!/bin/bash
# v3 assembly, run in the work dir (bg3/top3/players3/p3played0/p3playhead0/geo3.txt from layout3.py, intro/ from intro.cjs, phone/ from phone.cjs).
# The intro to 4.3 s, then the app page with the phone; Studio's music under it from the tap on the sound icon to the fade at the end.
set -e
read A1 B1 W1 P1 Q1 < geo3.txt
V=$1; M=$2; OUT=$3
D=172.4; S1=6.3; L1=202.92
d1=$(echo "(4.0+$S1)*1000/1" | bc)
ffmpeg -v error -y -framerate 30 -t 4.3 -i intro/%05d.jpg -framerate 30 -i phone/%05d.jpg -i "$V" \
 -loop 1 -framerate 30 -t $D -i bg3.png -loop 1 -framerate 30 -t $D -i top3.png \
 -loop 1 -framerate 30 -t $D -i p3played0.png -loop 1 -framerate 30 -t $D -i p3playhead0.png \
 -i "$M" -loop 1 -framerate 30 -t $D -i players3.png -filter_complex "
[1:v]tpad=start_duration=0.1:start_mode=clone,format=yuv420p,setsar=1,fps=30[ph];[2:v]format=yuv420p,setsar=1,fps=30[v8];
[ph][v8]xfade=transition=fade:duration=0.4:offset=7.0[scr];
[5:v]format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,W*clip((T-$S1)/$L1,0,1)),alpha(X,Y),0)'[w0];
[3:v]format=rgba[bg];[8:v]format=rgba,fade=t=in:st=6.15:d=0.35:alpha=1[pl];
[bg][scr]overlay=180:100:shortest=1[a];[a][4:v]overlay[b0];[b0][pl]overlay[b];
[b][w0]overlay=$A1:$B1[c];
[c][6:v]overlay=x='$A1+$W1*clip((t-$S1)/$L1,0,1)-2':y=$P1:enable='gte(t,6.15)',format=yuv420p,setsar=1[main];
[0:v]format=yuv420p,setsar=1,fps=30[in];[in][main]xfade=transition=fade:duration=0.3:offset=4.0[v];
[7:a]atrim=0:$(echo "$D-$S1" | bc),asetpts=PTS-STARTPTS,afade=t=in:d=0.2,afade=t=out:st=$(echo "$D-$S1-5" | bc):d=5,adelay=$d1|$d1,apad,atrim=0:$(echo "4.0+$D" | bc)[aud]" \
 -map "[v]" -map "[aud]" -r 30 -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -tune animation -c:a aac -b:a 192k -movflags +faststart "$OUT"
