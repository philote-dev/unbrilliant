#!/usr/bin/env bash
# Sequential intake for the batch-2 reference films.
# Fetch, build media, run the calibrated battery. Measurement only, no judgement.
# Sequential on purpose: the brief asks for it, and it keeps the log readable.
set -uo pipefail
cd "$(dirname "$0")/../.."
PY=sandbox/.venv/bin/python
OUT=.reference-cache/_batch2
mkdir -p "$OUT"

films=(
  "sana-summer26:Oed1R-6nDg8"
  "linear-releases:6dIwFoQ0eVg"
  "sana-studio-card:9Zocpt3Ij50"
  "linear-loops:_gBF27M7NHI"
  "linear-code-intel:eKDf7I0TYpg"
  "sana-ai-tutor:M7uDOqzNrP4"
  "raycast-2026:Mi173xGb0ZA"
  "linear-diffs:7gZBxBTapDQ"
  "claude-fable-5:Y9Wz2PV404E"
  "framer-shaders:zBxHm7VulRg"
  "elevenlabs-avatars:WbD89DyeuvM"
)

for entry in "${films[@]}"; do
  slug="${entry%%:*}"
  vid="${entry##*:}"
  echo "===== $slug ($vid)"
  if [ ! -f ".reference-cache/$slug/source.mp4" ]; then
    bash scripts/refkit/fetch.sh "$slug" "https://youtu.be/$vid" >"$OUT/$slug.fetch.log" 2>&1 \
      && echo "  fetched" || { echo "  FETCH FAILED, see $OUT/$slug.fetch.log"; continue; }
  else
    echo "  already cached"
  fi
  $PY scripts/refkit/refkit.py media "$slug" >"$OUT/$slug.media.log" 2>&1 && echo "  media ok"
  $PY scripts/refkit/refkit.py blocks "$slug" 0.7 11.2 >"$OUT/$slug.blocks.log" 2>&1 && echo "  blocks ok"
  $PY scripts/refkit/battery.py "$slug" >"$OUT/$slug.battery.txt" 2>&1 && echo "  battery ok"
  $PY scripts/refkit/refkit.py audio "$slug" >"$OUT/$slug.audio.json" 2>&1
  $PY scripts/refkit/vidkit.py audio ".reference-cache/$slug/source.mp4" >"$OUT/$slug.audio.txt" 2>&1
  $PY scripts/refkit/vidkit.py palette ".reference-cache/$slug/source.mp4" --fps 2 --n 12 \
      >"$OUT/$slug.palette.txt" 2>&1 && echo "  palette + audio ok"
done
echo "BATCH INTAKE COMPLETE"
