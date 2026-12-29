#!/bin/sh
# Synthetic "screen recording" with spoken narration and a silent gap, for testing. Usage: make-sample.sh [en|vi]
set -eu
cd "$(dirname "$0")/.."
ff=${FFMPEG_DIR:-/opt/homebrew/opt/ffmpeg-full/bin}/ffmpeg
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
if [ "${1:-en}" = vi ]; then
  voice=Linh
  a="Đầu tiên, chúng ta mở cửa sổ dòng lệnh và kiểm tra các pod đang chạy."
  b="Sau đó, bấm nút triển khai ở góc bên phải để cập nhật ứng dụng."
else
  voice=Samantha
  a="First, we open the terminal and check which pods are running."
  b="Then we press the deploy button in the top right corner to update the application."
fi
say -v "$voice" -o "$tmp/a.aiff" "$a"
say -v "$voice" -o "$tmp/b.aiff" "$b"
t() { echo "drawtext=fontfile=/System/Library/Fonts/Menlo.ttc:text='$1':x=$2:y=$3:fontsize=$4:fontcolor=$5"; }
# say can exit 0 without producing speech, for example when the voice is missing or audio is blocked.
"$ff" -hide_banner -i "$tmp/a.aiff" -af volumedetect -f null - 2>&1 | grep -q 'mean_volume: -[1-4]\{0,1\}[0-9]\.' || { echo "no speech from voice $voice" >&2; exit 1; }
screen="drawbox=x=40:y=110:w=960:h=840:color=0x11141a:t=fill,$(t '$ kubectl get pods' 70 150 34 white),$(t 'api-7d9f   1/1   Running' 70 215 28 0x7ee787),$(t 'web-5c2a   1/1   Running' 70 260 28 0x7ee787),drawbox=x=1270:y=130:w=280:h=80:color=0x2f81f7:t=fill,$(t 'Deploy' 1340 152 36 white),$(t 'SAMPLE - synthetic screen' 40 40 30 0x8b949e)"
out="${VIDEO_MAKER_MEDIA:-$HOME/Documents/video-maker}/raw/sample-${1:-en}.mp4"
mkdir -p "$(dirname "$out")"
"$ff" -y -loglevel error -f lavfi -i "color=c=0x21262d:s=1600x1000:r=30" -i "$tmp/a.aiff" -f lavfi -t 3 -i anullsrc=r=22050:cl=mono -i "$tmp/b.aiff" \
  -filter_complex "[1:a][2:a][3:a]concat=n=3:v=0:a=1[a];[0:v]$screen[v]" -map "[v]" -map "[a]" -shortest -c:v libx264 -pix_fmt yuv420p -c:a aac "$out"
echo "$out"
