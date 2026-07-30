#!/usr/bin/env python3
"""Fit a rigid 2D (scale plus translation) map between two frames.

Measures catalogue technique 6.9, the offline render shipped as a still: a
flat plate PNG moved by scale plus translation should have a raw
frame-to-frame difference that a rigid 2D fit collapses almost entirely,
because the fit is recovering the exact kind of motion that produced it.
Decodes both frames by exact frame index (timestamp seeking cannot reliably
resolve a one-frame discontinuity), then:

1. Reports `raw_mad`, the mean absolute difference between the two frames'
   grayscale values in a fixed box, with no transform applied.
2. Grid-searches scale and (dx, dy) translation (applied to frame 1, about
   the full frame's center) for the combination whose transformed box best
   matches frame 0's box, and reports that minimum as `fitted_mad`.

On a genuine plate (a single flat image moved rigidly) `fitted_mad` should
collapse well below `raw_mad`. On anything that is not a single rigidly
moved plate (for example two layers moving at different rates, which is
what a real camera move through a 3D scene produces) no single
scale-plus-translation can align both layers at once, so `fitted_mad`
should stay high. This script does not decide which is which; it is meant
to be run against both a plate composition and a non-plate control, and the
two results compared.

**Why the measurement box is `--box 1300,50,500,400` for this task's
compositions.** The box must sit entirely inside the plate's specular
highlight (a soft radial gradient) so every pixel carries the gradient's
roughly-constant local slope rather than mixing in flat background outside
the highlight; a box that straddles the highlight's edge would let the
edge's zero-slope region dilute the raw MAD in a way that has nothing to do
with whether the fit is rigid. It must also stay inside the visible plate
region and inside the 1920x1080 frame for the whole measured window. Follow
`swap_check.py`'s lesson (documented in its own docstring): a measurement
that is not restricted to the relevant region can silently lock onto the
wrong thing, so this script never operates on more than the requested box
for its MAD computations, only the grid search's affine remap touches the
full frame (because the remap needs source pixels from outside the box to
fill it in after a shift).

Usage:

    python plate_fit.py <video> <t0> <t1> --box x,y,w,h [--scale-range lo,hi] [--shift-range N] [--fps FPS]

Runtime: the default grid (0.005 scale step over a 0.15 range, 2px shift
step over a 121-wide range on each axis) is about 30 * 61 * 61, roughly
111600 transform evaluations per comparison. Measured on this project's
own hardware against the two techniques-lab renders, one full invocation
(raw_mad plus the grid search) takes about 6.5 minutes wall clock (390s
user time at 98% cpu), versus well under 2 seconds for drift_fit.py,
swap_check.py, or hold_check.py. That cost buys a single coarse pass over
the whole grid rather than a coarse-to-fine search, which is deliberate: a
coarse-to-fine refinement could converge on a different local optimum and
move the fitted_mad numbers this lab's pass conditions already record.
"""
import argparse
import subprocess
import sys

import numpy as np
from scipy import ndimage


def probe(path):
    import json
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json",
         "-show_streams", "-show_format", path],
        capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    v = next(s for s in d["streams"] if s["codec_type"] == "video")
    num, den = v["r_frame_rate"].split("/")
    return {"fps": float(num) / float(den), "w": v["width"], "h": v["height"],
            "dur": float(d["format"]["duration"])}


def exact(path, n0, n1, w, h):
    """Decode frames [n0, n1] inclusive, addressed by frame index."""
    n0 = max(0, n0)
    vf = f"select='between(n\\,{n0}\\,{n1})',scale={w}:{h}:flags=area"
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-vf", vf, "-vsync", "0",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    n = len(raw) // (w * h * 3)
    return np.frombuffer(raw[:n * w * h * 3], dtype=np.uint8).reshape(n, h, w, 3), n0


def decode_gray(video, frame_idx, w, h):
    frames, base = exact(video, frame_idx, frame_idx, w, h)
    if frames.shape[0] == 0:
        print(f"error: could not decode frame {frame_idx} from {video}", file=sys.stderr)
        sys.exit(1)
    return frames[0].astype(np.float64).mean(axis=2)


def best_fit(gray1_full, crop0, box, scale_lo, scale_hi, shift_n, w, h):
    """Grid search over (scale, dx, dy), scale about the full frame's center.

    A plate authored with CSS `transform: scale(s) translate(dx, dy)` (scale
    applied last, so it also scales the translation) satisfies, for any two
    frames of it, `frame_b(Q) == frame_a(center + scale*(Q - center + (dy,
    dx)))` where `scale` and `(dx, dy)` are the transform's own values at the
    later frame relative to the earlier one. This candidate builds exactly
    that map for each `(scale, dx, dy)` in the grid: output coordinate (r1,
    c1) in the box samples frame 1 at
    `(r0, c0) = center + scale * ((r1, c1) - center + (dy, dx))`.
    Only the requested box is ever materialised: the affine map's offset is
    shifted so `output_shape` covers just the box, not the whole frame, which
    keeps the grid search's per-candidate cost proportional to the box size
    rather than the full 1920x1080 frame.
    """
    x, y, bw, bh = box
    cy, cx = h / 2.0, w / 2.0

    best_mad = float("inf")
    best = None

    for scale in np.arange(scale_lo, scale_hi, 0.005):
        row_base = cy + scale * (y - cy)
        col_base = cx + scale * (x - cx)
        matrix = [[scale, 0.0], [0.0, scale]]
        for dx in range(-shift_n, shift_n + 1, 2):
            col_off = col_base + scale * dx
            for dy in range(-shift_n, shift_n + 1, 2):
                row_off = row_base + scale * dy
                sampled = ndimage.affine_transform(
                    gray1_full, matrix, offset=[row_off, col_off],
                    output_shape=(bh, bw), order=1, mode="constant", cval=0.0)
                mad = float(np.abs(sampled - crop0).mean())
                if mad < best_mad:
                    best_mad = mad
                    best = (float(scale), dx, dy)

    return best, best_mad


def main():
    p = argparse.ArgumentParser()
    p.add_argument("video")
    p.add_argument("t0", type=float)
    p.add_argument("t1", type=float)
    p.add_argument("--box", required=True, help="x,y,w,h in pixel coordinates")
    p.add_argument("--scale-range", default="1.00,1.15",
                    help="lo,hi passed to np.arange with a fixed 0.005 step")
    p.add_argument("--shift-range", type=int, default=60,
                    help="search dx and dy each over range(-N, N+1, 2)")
    p.add_argument("--fps", type=float, default=None,
                    help="override the probed fps")
    a = p.parse_args()

    m = probe(a.video)
    w, h = m["w"], m["h"]
    fps = a.fps if a.fps is not None else m["fps"]

    frame0_idx = round(a.t0 * fps)
    frame1_idx = round(a.t1 * fps)

    x, y, bw, bh = (int(v) for v in a.box.split(","))
    scale_lo, scale_hi = (float(v) for v in a.scale_range.split(","))

    gray0 = decode_gray(a.video, frame0_idx, w, h)
    gray1 = decode_gray(a.video, frame1_idx, w, h)

    crop0 = gray0[y:y + bh, x:x + bw]
    crop1_same = gray1[y:y + bh, x:x + bw]

    raw_mad = float(np.abs(crop0 - crop1_same).mean())
    print(f"frame0={frame0_idx}  frame1={frame1_idx}  box={x},{y},{bw},{bh}")
    print(f"raw_mad={raw_mad:.4f}")

    (best_scale, best_dx, best_dy), fitted_mad = best_fit(
        gray1, crop0, (x, y, bw, bh), scale_lo, scale_hi, a.shift_range, w, h)

    print(f"best_fit: scale={best_scale:.3f}  dx={best_dx}  dy={best_dy}")
    print(f"fitted_mad={fitted_mad:.4f}")


if __name__ == "__main__":
    main()
