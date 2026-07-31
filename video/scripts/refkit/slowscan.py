#!/usr/bin/env python3
"""Supplementary boundary scan for slow transitions the cut test cannot see.

Why this exists
---------------
The house cut detector scores each frame's difference against a LOCAL 15-frame
median. That local baseline is what makes it robust to a film's own contrast
range, and it is also a blind spot: a transition lasting more than about eight
frames lifts its own denominator, so the ratio collapses and the event is
rejected.

Measured on `sana-studio-card`, where three real fade-through-white boundaries
were missed:

    event    peak MAD   local median   ratio   MAD gate   ratio gate
    17.20s      10.47          2.143     4.9   passes     FAILS
    22.40s      11.66          2.939     4.0   passes     FAILS
    28.65s      11.53          3.328     3.5   passes     FAILS

All three clear the magnitude gate and all three fail the ratio gate. The
failure is structural, not a threshold that needs nudging, and it is worst on
bright films where absolute frame differences are compressed to begin with.

What this does instead
----------------------
Compares each frame with the frame half a second later. A hard cut and a slow
fade both move a lot of picture in half a second, but a fade spreads that
change over many frames, so it never spikes and never inflates a short local
median. Scored against a GLOBAL baseline for that reason.

Events already explained by a known cut are filtered out, so what is left is
the list of boundaries the cut pass may have missed. Everything it reports is
still a CANDIDATE and still has to be confirmed with `verify_frames.py`.

    python slowscan.py <slug|path> [--cuts 1.5,2.0,...] [--lag 0.5]
"""
import argparse
import os
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vidkit as vk  # noqa: E402

CACHE = Path(os.environ.get(
    "REFERENCE_CACHE", Path(__file__).resolve().parents[2] / ".reference-cache"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("target")
    ap.add_argument("--cuts", default="", help="known cut times, comma separated")
    ap.add_argument("--lag", type=float, default=0.5)
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()

    p = Path(a.target)
    path = str(p) if p.exists() else str(CACHE / a.target / "source.mp4")
    info = vk.probe(path)
    fps, dur = info["fps"], info["duration"]
    g = vk.gray_frames(path, 96, 54).astype(np.float32)

    lag = max(1, int(round(fps * a.lag)))
    dl = np.abs(g[lag:] - g[:-lag]).mean(axis=(1, 2))
    d1 = np.abs(np.diff(g, axis=0)).mean(axis=(1, 2))

    # global baseline: this is the whole point, no local median
    base = float(np.percentile(dl, 60))
    thr = max(base * 3.0, float(np.percentile(dl, 97)))

    peaks = []
    for i in range(1, len(dl) - 1):
        if dl[i] >= dl[i - 1] and dl[i] > dl[i + 1] and dl[i] > thr:
            if not peaks or i - peaks[-1] >= int(fps * 0.4):
                peaks.append(i)
            elif dl[i] > dl[peaks[-1]]:
                peaks[-1] = i

    known = [float(x) for x in a.cuts.split(",") if x.strip()]

    print(f"# {Path(path).parent.name}  {dur:.2f}s  {fps:.3f}fps")
    print(f"# {a.lag}s-lag diff: p60={base:.3f} threshold={thr:.3f}, "
          f"{len(peaks)} peaks, {len(known)} known cuts supplied")
    print(f"{'centre':>8} {'lagMAD':>8} {'width_f':>8} {'width_s':>8} {'peak1f':>8}  verdict")

    missed = []
    for pk in peaks:
        # the event is centred between frame pk and pk+lag
        c = (pk + lag / 2.0) / fps
        lo, hi = pk, pk
        half = dl[pk] * 0.5
        while lo > 0 and dl[lo - 1] > half:
            lo -= 1
        while hi < len(dl) - 1 and dl[hi + 1] > half:
            hi += 1
        # widest single-frame spike inside the span tells cut from fade
        s0, s1 = max(0, lo - 1), min(len(d1), hi + lag + 1)
        peak1 = float(d1[s0:s1].max()) if s1 > s0 else 0.0
        span_f = (hi - lo) + lag
        near = any(abs(c - k) < 0.6 for k in known)
        if near:
            v = "explained by a known cut"
        elif peak1 > 0.55 * dl[pk]:
            v = "spike present, likely a CUT the pass may have dropped"
            missed.append(c)
        else:
            v = "no spike, SLOW TRANSITION candidate"
            missed.append(c)
        print(f"{c:8.3f} {dl[pk]:8.2f} {span_f:8d} {span_f/fps:8.3f} {peak1:8.2f}  {v}")

    print(f"\nunexplained = {', '.join(f'{t:.3f}' for t in missed)}")
    print(f"## {len(missed)} boundaries not accounted for by the supplied cut list")
    print("## confirm every one with verify_frames.py before believing it")


if __name__ == "__main__":
    main()
