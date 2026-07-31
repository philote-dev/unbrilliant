#!/usr/bin/env bash
# runall.sh <slug>  -- standard measurement battery, fixed parameters
set -euo pipefail
S="$1"
D=".reference-cache/$S"
V="$D/source.mp4"
PY="sandbox/.venv/bin/python"
K="$PY scripts/refkit/vidkit.py"

echo "########## $S"
$K probe "$V"
echo; echo "########## CUTS (abs 12 / ratio 5, wide scan)"
$K cuts "$V" --abs 12 --ratio 5 --top 40
echo; echo "########## CUTS (abs 30 / ratio 20, confident)"
$K cuts "$V" --abs 30 --ratio 20 --top 0
echo; echo "########## MOTION (thresh 1.2 smooth 0.2 minseg 0.15)"
$K motion "$V" --thresh 1.2 --smooth 0.2 --minseg 0.15
echo; echo "########## BEATS (thresh 0.45)"
$K beats "$V" --thresh 0.45 --minsep 0.35
echo; echo "########## BEATS (thresh 0.8)"
$K beats "$V" --thresh 0.8 --minsep 0.35
echo; echo "########## PALETTE (2fps, point-sampled)"
$K palette "$V" --fps 2 --n 14
echo; echo "########## AUDIO"
$K audio "$V"
