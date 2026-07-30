#!/usr/bin/env python3
"""Check a hold-length schedule against detected cut positions.

Measures catalogue technique 4.7, the accelerando ramp into a metronome: a
run of flat-color plate cuts whose hold lengths shrink on a non-uniform
schedule down to a floor, then hold that floor exactly. `vidkit.py`'s
`cutscan` and `cuts` commands exist for general cut detection, but their
default non-maximum-suppression window (0.25s, about 7.5 frames at 30fps)
is wider than several of this composition's holds (as short as 5-6
frames), so they would merge or drop adjacent cuts. This driver detects
every frame-to-frame difference spike above a fixed threshold with no
suppression window at all, which is safe here because the composition's
two alternating fill colors cover the whole frame and there is no motion
inside a plate to produce a false positive.

Usage:

    python hold_check.py <video> [--thresh 50.0]
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vidkit as vk  # noqa: E402


def main():
    p = argparse.ArgumentParser()
    p.add_argument("video")
    p.add_argument("--thresh", type=float, default=50.0)
    a = p.parse_args()

    g = vk.gray_frames(a.video)
    d, _ = vk.diff_signal(g)

    cut_frames = [i + 1 for i, val in enumerate(d) if val > a.thresh]
    total_frames = len(d) + 1
    boundaries = [0] + cut_frames + [total_frames]
    hold_lengths = [boundaries[i + 1] - boundaries[i] for i in range(len(boundaries) - 1)]

    print("cut_frames = " + ", ".join(str(x) for x in cut_frames))
    print("hold_lengths = " + ", ".join(str(x) for x in hold_lengths))


if __name__ == "__main__":
    main()
