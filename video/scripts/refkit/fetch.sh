#!/usr/bin/env bash
# fetch.sh <slug> <youtube-url> [still-interval-seconds]
# Downloads source.mp4 and builds contact-sheet.png, review-960.mp4, stills/tNN.jpg
set -euo pipefail

SLUG="$1"
URL="$2"
IVL="${3:-2}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$ROOT/.reference-cache/$SLUG"
mkdir -p "$DIR/stills" "$DIR/analysis"

if [ ! -f "$DIR/source.mp4" ]; then
  yt-dlp -f 'bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080]+bestaudio/best[height<=1080]' \
    --merge-output-format mp4 -o "$DIR/source.mp4" "$URL"
fi

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$DIR/source.mp4")
echo "duration=$DUR"

# stills every IVL seconds, named by whole second
rm -f "$DIR"/stills/*.jpg
ffmpeg -v error -i "$DIR/source.mp4" -vf "fps=1/$IVL,scale=960:-2" \
  -q:v 3 -frame_pts 0 "$DIR/stills/s%03d.jpg"
i=0
for f in "$DIR"/stills/s*.jpg; do
  t=$(printf "%03d" $((i * IVL)))
  mv "$f" "$DIR/stills/t$t.jpg"
  i=$((i + 1))
done

# contact sheet: 6 columns, tiles at the same interval
N=$(ls "$DIR"/stills/*.jpg | wc -l | tr -d ' ')
ROWS=$(( (N + 5) / 6 ))
ffmpeg -v error -y -i "$DIR/source.mp4" \
  -vf "fps=1/$IVL,scale=320:-2,tile=6x${ROWS}:margin=4:padding=3:color=0x101010" \
  -frames:v 1 -q:v 3 "$DIR/contact-sheet.png"

# review copy
ffmpeg -v error -y -i "$DIR/source.mp4" -vf "scale=960:-2" -c:v libx264 -crf 26 \
  -preset veryfast -c:a aac -b:a 96k "$DIR/review-960.mp4"

echo "stills: $N  contact-sheet rows: $ROWS"
ls -la "$DIR"
