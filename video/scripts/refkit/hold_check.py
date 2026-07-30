#!/usr/bin/env python3
"""Check a hold-length schedule against detected cut positions.

Measures catalogue technique 4.7, the accelerando ramp into a metronome: a
run of flat-color plate cuts whose hold lengths shrink on a non-uniform
schedule down to a floor, then hold that floor exactly. `vidkit.py`'s
`cutscan` and `cuts` commands exist for general cut detection, but their
default non-maximum-suppression window (0.25s, about 7.5 frames at 30fps)
is wider than several of this composition's holds (as short as 5-6
frames), so they would merge or drop adjacent cuts. This driver keeps
`vidkit.py`'s own cut-detection idiom (a MAD-vs-local-median ratio test,
not a suppression window) and only replaces the NMS step with a narrower
one-frame dedup that cannot merge genuine short holds.

Normalisation: an earlier version of this script gated cuts on a raw
absolute MAD threshold (`d[i] > 50.0`). That is exactly the mistake this
repo's own `battery.py` documents in its "Why spatial sd and not MAD
p99" note: an absolute luma-delta threshold is only meaningful for the
one video it was tuned on, because MAD scales with a film's own contrast
range. Point a fixed `> 50.0` test at a lower-contrast pair of plates and
it under-fires, or worse, silently passes on a genuine cut between two
plates of similar luma.

The fix is to reuse `vidkit.py`'s own cut-detection convention (see its
`cmd_cuts`) rather than inventing a third one: score every frame-to-frame
step against a *local* baseline with `local_median()`, so the test is
`d[i] > abs_floor and ratio[i] > ratio_floor` where `ratio[i] = d[i] /
max(local_median(d)[i], 0.4)`. This is the right normaliser for a cut
test specifically (as opposed to `battery.py`'s spatial-sd normalisation,
which rescales a *whole-film* motion/beat threshold by that film's global
contrast, a different quantity measured over smoothed regions rather than
a per-frame spike against its own neighbourhood). A cut is, by
definition, a spike against its local neighbourhood, so a local baseline
is the correct denominator regardless of how bright or dark the two
plates on either side of it are; it would keep working even if this
composition's fills were changed to two similar low-contrast greys.

`local_median()`'s window must stay narrower than the shortest genuine
hold (5 frames here) so it can never itself straddle two real cuts and
get contaminated by them; `--win` defaults to `vidkit.py cuts`'s own
default of 15, which this script's own measurement (see the report)
confirms still reproduces the exact expected schedule on this render,
since cuts never make up anywhere near half of any local window at this
composition's cut density. `--abs` and `--ratio` default to
`vidkit.py cuts`'s own defaults (16.0 and 8.0) for the same reason: reuse
the repo's already-validated cut thresholds rather than a fresh
composition-specific magic number.

Dedup: a boolean threshold crossing has no protection against a two-frame
compression ramp registering as two adjacent crossings for one real cut.
`vidkit.py`'s general-purpose 0.25s NMS window would fix that, but it is
wider than several of this composition's holds and would wrongly merge
genuine adjacent cuts (some holds are only 5 frames apart). Instead this
script only collapses *immediately consecutive* frame indices (a run
where each crossing is exactly one frame after the previous one) into a
single boundary at the first frame of the run. That is the narrowest
dedup that still helps: it cannot merge two real cuts unless they are
literally back to back at every intermediate frame, which never happens
in this composition since the shortest hold is 5 frames, and it removes
the exact failure mode described above. No crossing in the current render
is actually adjacent to another (confirmed in the report), so this dedup
is a no-op here and only a future-composition safeguard.

Usage:

    python hold_check.py <video> [--abs 16.0] [--ratio 8.0] [--win 15]
"""
import argparse
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vidkit as vk  # noqa: E402


def dedup_consecutive(cut_frames):
    """Collapse runs of immediately-consecutive frame indices (each one frame
    after the last) to the first frame of the run. Leaves any pair more than
    one frame apart untouched, so it can never merge two genuine cuts."""
    if not cut_frames:
        return []
    out = [cut_frames[0]]
    for f in cut_frames[1:]:
        if f == out[-1] + 1:
            continue
        out.append(f)
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("video")
    p.add_argument("--abs", dest="abs_", type=float, default=16.0)
    p.add_argument("--ratio", type=float, default=8.0)
    p.add_argument("--win", type=int, default=15)
    a = p.parse_args()

    g = vk.gray_frames(a.video)
    d, _ = vk.diff_signal(g)
    lm = vk.local_median(d, half=a.win)
    ratio = d / np.maximum(lm, 0.4)

    raw_cut_frames = [i + 1 for i, val in enumerate(d) if val > a.abs_ and ratio[i] > a.ratio]
    cut_frames = dedup_consecutive(raw_cut_frames)

    total_frames = len(d) + 1
    boundaries = [0] + cut_frames + [total_frames]
    hold_lengths = [boundaries[i + 1] - boundaries[i] for i in range(len(boundaries) - 1)]

    print("cut_frames = " + ", ".join(str(x) for x in cut_frames))
    print("hold_lengths = " + ", ".join(str(x) for x in hold_lengths))


if __name__ == "__main__":
    main()
