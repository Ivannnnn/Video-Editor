ffmpeg \
-i 1.mp4 \
-i 2.mp4 \
-i transition-1.mp4 \
-filter_complex "
[0:v]setpts=PTS-STARTPTS[v0];
[1:v]setpts=PTS-STARTPTS[v1];

[v0][v1]concat=n=2:v=1:a=0[base];

[2:v]setpts=(PTS-STARTPTS)*0.225225+4.654/TB,
fade=t=in:st=4.654:d=0.04,
fade=t=out:st=4.864:d=0.04[tr];

[base]format=gbrp[base_rgb];
[tr]format=gbrp[tr_rgb];
[base_rgb][tr_rgb]blend=all_mode=screen:all_opacity=1,format=yuv420p[v];

[0:a]asetpts=PTS-STARTPTS[a0];
[1:a]asetpts=PTS-STARTPTS[a1];
[a0][a1]concat=n=2:v=0:a=1[a]
" \
-map "[v]" \
-map "[a]" \
-c:v libx264 -crf 18 -preset veryfast \
-c:a aac -b:a 192k \
-pix_fmt yuv420p \
-movflags +faststart \
output.mp4