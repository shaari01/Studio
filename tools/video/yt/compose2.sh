#!/bin/bash
# v2 assembly, run in the work dir (bg2/top2/played*/playhead*/geo2.txt from layout2.py, intro/ from intro.cjs, phone/ from phone.cjs).
# The intro to 4.3 s, then the app page with the phone; the 75 s sound plays first, then the long one until the fade at the end.
set -e
{ read A1 B1 W1 P1 Q1; read A2 B2 W2 P2 Q2; } < geo2.txt
V=$1; M75=$2; M203=$3; OUT=$4
D=172.4; S1=6.3; L1=75.024; S2=81.324; L2=202.92
d1=$(echo "(4.0+$S1)*1000/1" | bc); d2=$(echo "(4.0+$S2)*1000/1" | bc)
ffmpeg -v error -y -framerate 30 -t 4.3 -i intro/%05d.jpg -framerate 30 -i phone/%05d.jpg -i "$V" \
 -loop 1 -framerate 30 -t $D -i bg2.png -loop 1 -framerate 30 -t $D -i top2.png \
 -loop 1 -framerate 30 -t $D -i played0.png -loop 1 -framerate 30 -t $D -i played1.png \
 -loop 1 -framerate 30 -t $D -i playhead0.png -loop 1 -framerate 30 -t $D -i playhead1.png \
 -i "$M75" -i "$M203" -loop 1 -framerate 30 -t $D -i players.png -filter_complex "
[1:v]tpad=start_duration=0.1:start_mode=clone,format=yuv420p,setsar=1,fps=30[ph];[2:v]format=yuv420p,setsar=1,fps=30[v8];
[ph][v8]xfade=transition=fade:duration=0.4:offset=7.0[scr];
[5:v]format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,W*clip((T-$S1)/$L1,0,1)),alpha(X,Y),0)'[w0];
[6:v]format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(X,W*clip((T-$S2)/$L2,0,1)),alpha(X,Y),0)'[w1];
[3:v]format=rgba[bg];
[11:v]format=rgba,fade=t=in:st=6.15:d=0.35:alpha=1[pl];
[bg][scr]overlay=180:80:shortest=1[a];[a][4:v]overlay[b0];[b0][pl]overlay[b];
[b][w0]overlay=$A1:$B1[c];[c][w1]overlay=$A2:$B2[d];
[d][7:v]overlay=x='$A1+$W1*clip((t-$S1)/$L1,0,1)-2':y=$P1:enable='gte(t,6.15)'[e];[e][8:v]overlay=x='$A2+$W2*clip((t-$S2)/$L2,0,1)-2':y=$P2:enable='gte(t,6.15)',format=yuv420p,setsar=1[main];
[0:v]format=yuv420p,setsar=1,fps=30[in];[in][main]xfade=transition=fade:duration=0.3:offset=4.0[v];
[9:a]afade=t=in:d=0.2,adelay=$d1|$d1[a1];
[10:a]atrim=0:$(echo "$D-$S2" | bc),asetpts=PTS-STARTPTS,afade=t=out:st=$(echo "$D-$S2-5" | bc):d=5,adelay=$d2|$d2[a2];
[a1][a2]amix=inputs=2:normalize=0:duration=longest,atrim=0:$(echo "4.0+$D" | bc)[aud]" \
 -map "[v]" -map "[aud]" -r 30 -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -tune animation -c:a aac -b:a 192k -movflags +faststart "$OUT"
