#!/usr/bin/env python3
"""Colour-aware cut scan, for cuts that luma differencing cannot see.

Why this exists
---------------
Both the cut pass and `slowscan.py` work on grayscale. Two shots can differ
completely in content and still share a luma distribution, and when they do the
frame difference stays near the noise floor. The worst real case in this batch
is the closing sequence of `claude-fable-5`: 29 archival plates cut against each
other, all on the same cream paper ground. Luma MAD across those cuts sits near
11 against a film p99 of 53.7, so the cut pass found 16 of 29 and missed 13, all
inside the passage the film builds to.

This adds two signals the grayscale pass throws away:

  chroma MAD  mean absolute difference of the a and b channels of a cheap
              opponent-colour transform, which sees a hue change at constant
              lightness
  RGB histD   chi-square-ish distance between 8x8x8 RGB histograms, which sees a
              change of palette even when both the layout and the brightness
              hold still

Neither replaces the luma pass; a cut that luma sees is usually the easier read.
Run this in addition, and confirm anything new with `verify_frames.py`.

    python chromascan.py <slug|path> [--cuts 1.5,2.0,...]
"""
import argparse
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vidkit as vk  # noqa: E402

CACHE = Path(os.environ.get(
    "REFERENCE_CACHE", Path(__file__).resolve().parents[2] / ".reference-cache"))


def rgb_all(path, w=64, h=36):
    cmd = ["ffmpeg", "-v", "error", "-i", path,
           "-vf", f"scale={w}:{h}:flags=area", "-f", "rawvideo",
           "-pix_fmt", "rgb24", "-"]
    raw = subprocess.run(cmd, capture_output=True).stdout
    n = len(raw) // (w * h * 3)
    return np.frombuffer(raw[:n * w * h * 3], dtype=np.uint8).reshape(n, h, w, 3)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("target")
    ap.add_argument("--cuts", default="")
    a = ap.parse_args()

    p = Path(a.target)
    path = str(p) if p.exists() else str(CACHE / a.target / "source.mp4")
    info = vk.probe(path)
    fps = info["fps"]
    fr = rgb_all(path).astype(np.float32)
    n = fr.shape[0]

    # opponent colour: chroma without lightness
    R, G, B = fr[..., 0], fr[..., 1], fr[..., 2]
    ca = R - G
    cb = 0.5 * (R + G) - B
    dchroma = (np.abs(np.diff(ca, axis=0)) + np.abs(np.diff(cb, axis=0))).mean(axis=(1, 2))

    # 8x8x8 RGB histogram distance
    q = (fr.astype(np.int32) >> 5)
    key = (q[..., 0] << 6) | (q[..., 1] << 3) | q[..., 2]
    flat = key.reshape(n, -1)
    hist = np.stack([np.bincount(f, minlength=512) for f in flat]).astype(np.float32)
    hist /= hist.sum(axis=1, keepdims=True)
    dhist = 0.5 * np.abs(np.diff(hist, axis=0)).sum(axis=1)

    known = [float(x) for x in a.cuts.split(",") if x.strip()]

    # Same shape as the luma cut pass: local median for the baseline, then the
    # event-width test. A raw percentile threshold on the colour signals alone
    # is unusable, it returns 22 false positives on the calibration film.
    lm = vk.local_median(dhist, half=15)
    ratio = dhist / np.maximum(lm, 0.004)
    raw = [i for i in range(len(dhist))
           if dhist[i] > 0.35 and ratio[i] > 5.0]
    sel = vk.nms(raw, dhist, max(1, int(round(0.25 * fps))))

    print(f"# {Path(path).parent.name}  {info['duration']:.2f}s  {fps:.3f}fps")
    print(f"# RGB-hist gate 0.35 with local ratio > 5: "
          f"{len(raw)} raw, {len(sel)} after NMS, {len(known)} known cuts supplied")
    print(f"{'t':>9} {'RGBhistD':>10} {'ratio':>8} {'chroma':>8} {'width':>7}  verdict")
    new = []
    for pk in sel:
        half = dhist[pk] * 0.35
        lo = hi = pk
        while lo > 0 and dhist[lo - 1] > max(half, 2.5 * lm[lo - 1]):
            lo -= 1
        while hi < len(dhist) - 1 and dhist[hi + 1] > max(half, 2.5 * lm[hi + 1]):
            hi += 1
        w = hi - lo + 1
        t = (pk + 1) / fps
        seen = any(abs(t - k) < 0.35 for k in known)
        v = ("explained" if seen else
             ("CUT candidate" if w <= 2 else "transition"))
        print(f"{t:9.3f} {dhist[pk]:10.4f} {ratio[pk]:8.1f} {dchroma[pk]:8.1f} "
              f"{w:7d}  {v}")
        if not seen and w <= 2:
            new.append(t)
    print(f"\nunexplained = {', '.join(f'{t:.3f}' for t in new)}")
    print(f"## {len(new)} colour-side CUT candidates not in the supplied list")
    print("## confirm each with verify_frames.py before believing it")


if __name__ == "__main__":
    main()
