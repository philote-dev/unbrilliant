#!/usr/bin/env python3
"""Calibrated measurement battery. One fixed method, applied identically.

A driver over `vidkit.py`, not a replacement for it. It exists so that twelve
films are measured with the same settings and the numbers can be compared.

    python battery.py <slug|path>

Why the thresholds are film-relative
------------------------------------
`vidkit.py motion --thresh 1.5` reproduces the Aside record (31.9% motion
against a recorded 33%). Applied unchanged to a near-black film it is
meaningless: Linear Agent has a mean frame-difference of 0.197 against Aside's
1.85, so a fixed luma threshold reports it 99.1% still when text is visibly
typing on. Absolute luma deltas scale with a film's contrast range; perceived
motion does not.

So both thresholds are a fraction of the film's own **spatial standard
deviation**, the standard deviation of pixel luma across all frames, with the
fraction fixed by the Aside calibration (sd 104.74):

    motion threshold = 0.014321 * sd     (0.014321 * 104.74 = 1.50)
    beat   threshold = 0.025778 * sd     (0.025778 * 104.74 = 2.70)

Why spatial sd and not MAD p99
------------------------------
This normaliser was p99 of the frame-difference signal and that was wrong. p99
is a property of how much the film MOVES, so normalising by it partly divides
out the quantity being measured, and it is inflated by cuts, which are the
largest frame differences in any film. The ratio p99/p50 across this batch runs
from 6 to 180 and tracks cut count rather than contrast:

    film              cuts    p99     p99/p50   motion% under p99-norm
    claude-fable-5      46   53.68      152.6     4.0   <- live action, absurd
    framer-shaders      31    2.43      180.0    11.4
    linear-releases      6    1.18        6.3    70.2   <- same cohort, 17x apart
    linear-loops         7    0.96        7.8    59.3

Claude Fable 5 is 113 seconds of people talking to camera and cannot be 4% in
motion. Its 46 cuts push p99 to 53.68, the threshold to 5.17, and real movement
below the floor. Spatial sd is a property of the PICTURE rather than of its
motion, so cuts do not inflate it. Switching to it moves Fable 5 to 28.6%,
Framer Shaders to 4.1% (a mostly static screencast, which is right), and
compresses the Linear cohort from a 3.3x spread to 2.1x, while reproducing the
Aside calibration exactly on both measures.

Known limitation: whole-frame differencing dilutes LOCALISED motion. A shader
canvas occupying a third of the frame, or one person moving inside a wide white
set, both under-report. Measure those region by region rather than trusting the
global figure.

Cut detection is unchanged from the house method: MAD against a local 15-frame
median, then the event-width test. Width is inherently a ratio test already, so
it needs no normalisation. Every candidate still has to be confirmed frame by
frame with `verify_frames.py triplet`.
"""
import os
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vidkit as vk  # noqa: E402

ASIDE_SD = 104.74        # spatial sd of the calibration film
MOTION_K = 1.5 / ASIDE_SD
BEAT_K = 2.7 / ASIDE_SD

CACHE = Path(os.environ.get(
    "REFERENCE_CACHE", Path(__file__).resolve().parents[2] / ".reference-cache"))


def resolve(arg):
    p = Path(arg)
    return str(p) if p.exists() else str(CACHE / arg / "source.mp4")


def segments(flags, fps, minseg):
    minf = max(1, int(round(minseg * fps)))
    f = flags.copy()
    i = 0
    while i < len(f):
        j = i
        while j < len(f) and f[j] == f[i]:
            j += 1
        if j - i < minf and i > 0:
            f[i:j] = f[i - 1]
        i = j
    runs, cur, st = [], f[0], 0
    for i in range(1, len(f)):
        if f[i] != cur:
            runs.append((cur, st / fps, i / fps))
            cur, st = f[i], i
    runs.append((cur, st / fps, len(f) / fps))
    return runs


def main(arg):
    path = resolve(arg)
    info = vk.probe(path)
    fps, dur = info["fps"], info["duration"]
    g = vk.gray_frames(path)
    sd = float(g.astype("float32").std())
    d, hd = vk.diff_signal(g)
    lm = vk.local_median(d)
    ratio = d / np.maximum(lm, 0.4)
    p99 = float(np.percentile(d, 99))

    print(f"# {path}")
    print(f"# {dur:.2f}s  {fps:.3f}fps  {info['w']}x{info['h']}  "
          f"{info['nb_frames']} frames  {info['vcodec']}")
    print(f"# mean frame luma {g.mean():.1f}/255  spatial sd {sd:.1f}   "
          f"MAD mean={d.mean():.3f} p50={np.percentile(d,50):.3f} "
          f"p90={np.percentile(d,90):.3f} p99={p99:.3f} max={d.max():.2f}")

    # ---- cut candidates: MAD vs local median, then the event-width test
    raw = [i for i in range(len(d)) if d[i] > 0.55 * p99 and ratio[i] > 5.0]
    sel = vk.nms(raw, d, max(1, int(round(0.25 * fps))))
    print(f"\n## CUT CANDIDATES (MAD > 0.55*p99 = {0.55*p99:.2f}, ratio > 5)")
    print(f"{'t':>8} {'frame':>7} {'MAD':>7} {'ratio':>7} {'histD':>6} {'width':>6}  verdict")
    cuts, trans = [], []
    for pk in sel:
        half = d[pk] * 0.35
        lo = pk
        while lo > 0 and d[lo - 1] > max(half, 2.5 * lm[lo - 1]):
            lo -= 1
        hi = pk
        while hi < len(d) - 1 and d[hi + 1] > max(half, 2.5 * lm[hi + 1]):
            hi += 1
        w = hi - lo + 1
        t = (pk + 1) / fps
        (cuts if w <= 2 else trans).append(t)
        print(f"{t:8.3f} {pk+1:7d} {d[pk]:7.2f} {ratio[pk]:7.1f} {hd[pk]:6.3f} "
              f"{w:6d}  {'CUT' if w <= 2 else 'transition'}")
    print(f"\ncandidate_cuts = {', '.join(f'{t:.3f}' for t in cuts)}")
    print(f"candidate_transitions = {', '.join(f'{t:.3f}' for t in trans)}")
    print("!! every candidate must be confirmed with verify_frames.py triplet")
    if cuts:
        L = np.diff([0.0] + cuts + [dur])
        print(f"if all confirmed: shots={len(L)} mean={L.mean():.2f} "
              f"median={np.median(L):.2f} min={L.min():.2f} max={L.max():.2f}")
        print("shot_lengths = " + ", ".join(f"{x:.2f}" for x in L))

    # ---- beats, film-relative threshold
    bthr = BEAT_K * sd
    k = max(1, int(round(fps * 0.13)))
    sm = np.convolve(d, np.ones(k) / k, mode="same")
    minf = int(round(0.40 * fps))
    peaks = []
    for i in range(1, len(sm) - 1):
        if sm[i] >= sm[i - 1] and sm[i] >= sm[i + 1] and sm[i] > bthr:
            if not peaks or i - peaks[-1] >= minf:
                peaks.append(i)
            elif sm[i] > sm[peaks[-1]]:
                peaks[-1] = i
    bt = [p / fps for p in peaks]
    BL = np.diff([0.0] + bt + [dur])
    print(f"\n## PERCEIVED BEATS (thr {bthr:.3f} = {BEAT_K:.6f}*sd, minsep 0.40s)")
    print(f"beats={len(BL)} mean={BL.mean():.2f} median={np.median(BL):.2f} "
          f"min={BL.min():.2f} max={BL.max():.2f} bps={len(BL)/dur:.2f}")
    print("beat_boundaries = " + ", ".join(f"{t:.2f}" for t in bt))
    print("beat_lengths = " + ", ".join(f"{x:.2f}" for x in BL))
    w10 = int(np.ceil(dur / 10.0))
    print("beats per 10s: " + ", ".join(
        str(sum(1 for t in bt if i * 10 <= t < (i + 1) * 10)) for i in range(w10)))

    # ---- motion, film-relative threshold
    mthr = MOTION_K * sd
    ks = max(1, int(round(fps * 0.20)))
    sm2 = np.convolve(d, np.ones(ks) / ks, mode="same")
    runs = segments(sm2 > mthr, fps, 0.25)
    mv = [(s, e) for f_, s, e in runs if f_]
    hd_ = [(s, e) for f_, s, e in runs if not f_]
    mvl = np.array([e - s for s, e in mv]) if mv else np.array([0.0])
    hdl = np.array([e - s for s, e in hd_]) if hd_ else np.array([0.0])
    print(f"\n## MOTION BUDGET (thr {mthr:.3f} = {MOTION_K:.6f}*sd, "
          f"smooth 0.20s, minseg 0.25s)")
    print(f"MOTION: {len(mv)} segments, {mvl.sum():.2f}s "
          f"({100*mvl.sum()/dur:.1f}%), mean {mvl.mean():.2f}s")
    print(f"HOLD:   {len(hd_)} segments, {hdl.sum():.2f}s "
          f"({100*hdl.sum()/dur:.1f}%), mean {hdl.mean():.2f}s")
    print("longest holds: " + ", ".join(
        f"{s:.1f}-{e:.1f}({e-s:.1f}s)"
        for s, e in sorted(hd_, key=lambda x: x[1] - x[0], reverse=True)[:8]))


if __name__ == "__main__":
    main(sys.argv[1])
