#!/usr/bin/env python3
"""Check a velocity-preserving swap: unchanged rate plus a one-frame content flip.

Measures catalogue technique 5.18. Two subcommands:

    python swap_check.py rate <video> --frames <n0,n1,...> [--axis x] [--thresh 200] [--fps 30]
    python swap_check.py content <video> --frames <n0,n1,...> --box x,y,w,h [--fps 30]

`rate` fits a moving marker's centroid across the requested frames to a
straight line, the same algorithm as `drift_fit.py`, so it can be called
once on frames before the swap and once on frames after it to confirm the
rate is unchanged across the discontinuity.

`content` decodes every consecutive pair of frames in the requested list,
crops both frames of each pair to a fixed box, and reports the mean
absolute difference (MAD) of the grayscale crops for each pair, so a
single-frame content swap shows up as exactly one high-MAD pair against a
run of near-zero MAD pairs everywhere else.

Trap: `rate` takes a whole-frame centroid of every pixel above `--thresh`,
which means it measures whatever is brightest and largest in the frame,
not necessarily whatever you meant to track. It only isolates your marker
if nothing else in the frame clears the threshold. A large bright element
that enters partway through (a swapped card, a wipe, a flash) will capture
the centroid the moment it outweighs the tracked object in pixel count,
even if that element never moves. Worked example from this composition:
a 48px marker at luma 255 measures 1740 pixels above threshold 230, and a
400x100 card that flips to `rgb(210, 210, 210)` puts all 40000 of its pixels
above the default threshold of 200, about 23 times larger. (38400 of those
sit at exactly luma 210 and the rest a shade either side after encoding,
which is why a pixel census and the card's plain geometry disagree slightly.
The number that matters is how many pixels clear the gate, which is all of
them.) Once the card is above
threshold it dominates the centroid outright and the reported slope drags
from -7.99 px/s down to -0.33 px/s, even though the marker's own motion
never changed. The fix is to choose `--thresh` (or add a cropping box, if
one is ever needed) so it isolates only the object you intend to track;
here, `--thresh 230` sits between the card's 210 and the marker's 255 and
excludes the card cleanly.
"""
import argparse
import subprocess
import sys

import numpy as np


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


def centroid(frame, axis, thresh):
    luma = frame.astype(np.float32).mean(axis=2)
    mask = luma >= thresh
    coords = np.argwhere(mask)
    if coords.size == 0:
        return None
    col = 0 if axis == "y" else 1
    return float(coords[:, col].mean())


def cmd_rate(a):
    m = probe(a.video)
    fps = a.fps if a.fps is not None else m["fps"]
    dimension = m["h"] if a.axis == "y" else m["w"]

    frame_indices = [int(x) for x in a.frames.split(",")]

    ts = []
    centroids = []
    for n in frame_indices:
        frames, base = exact(a.video, n, n, m["w"], m["h"])
        if frames.shape[0] == 0:
            print(f"error: could not decode frame {n} from {a.video}", file=sys.stderr)
            sys.exit(1)
        c = centroid(frames[0], a.axis, a.thresh)
        if c is None:
            print(
                f"error: no pixel at or above thresh={a.thresh} in frame {n}; "
                "cannot compute centroid", file=sys.stderr)
            sys.exit(1)
        t = n / fps
        ts.append(t)
        centroids.append(c)
        print(f"n={n}  t={t:.4f}s  centroid={c:.3f}")

    t_arr = np.array(ts, dtype=np.float64)
    c_arr = np.array(centroids, dtype=np.float64)

    slope, intercept = np.polyfit(t_arr, c_arr, 1)
    fitted = slope * t_arr + intercept
    ss_res = float(np.sum((c_arr - fitted) ** 2))
    ss_tot = float(np.sum((c_arr - c_arr.mean()) ** 2))
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else float("nan")
    rate_pct = 100 * abs(slope) / dimension

    print(f"slope={slope:.4f} px/s")
    print(f"R2={r2:.6f}")
    print(f"rate_pct={rate_pct:.4f}%")


def cmd_content(a):
    m = probe(a.video)

    frame_indices = [int(x) for x in a.frames.split(",")]
    for i in range(len(frame_indices) - 1):
        if frame_indices[i + 1] != frame_indices[i] + 1:
            print(
                "error: --frames must be consecutive integers, "
                f"got {frame_indices[i]} then {frame_indices[i + 1]}",
                file=sys.stderr)
            sys.exit(1)

    x, y, w, h = (int(v) for v in a.box.split(","))

    n0, n1 = frame_indices[0], frame_indices[-1]
    frames, base = exact(a.video, n0, n1, m["w"], m["h"])
    if frames.shape[0] != (n1 - n0 + 1):
        print(
            f"error: expected {n1 - n0 + 1} decoded frames, got {frames.shape[0]}",
            file=sys.stderr)
        sys.exit(1)

    crops = frames[:, y:y + h, x:x + w, :].astype(np.float64).mean(axis=3)

    for i in range(len(frame_indices) - 1):
        a_idx = frame_indices[i] - base
        b_idx = frame_indices[i + 1] - base
        mad = float(np.abs(crops[a_idx] - crops[b_idx]).mean())
        print(f"{frame_indices[i]}-{frame_indices[i + 1]}: MAD={mad:.4f}")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="command", required=True)

    p_rate = sub.add_parser("rate", help="fit a moving marker's centroid to a line")
    p_rate.add_argument("video")
    p_rate.add_argument("--frames", required=True,
                         help="comma-separated integer frame indices")
    p_rate.add_argument("--axis", choices=("x", "y"), default="x")
    p_rate.add_argument("--thresh", type=float, default=200.0)
    p_rate.add_argument("--fps", type=float, default=None,
                         help="override the probed fps")

    p_content = sub.add_parser(
        "content", help="report per-frame-pair MAD in a fixed box")
    p_content.add_argument("video")
    p_content.add_argument("--frames", required=True,
                            help="comma-separated consecutive integer frame indices")
    p_content.add_argument("--box", required=True, help="x,y,w,h in pixel coordinates")
    p_content.add_argument("--fps", type=float, default=None,
                            help="override the probed fps (unused, kept for symmetry)")

    a = p.parse_args()

    if a.command == "rate":
        cmd_rate(a)
    elif a.command == "content":
        cmd_content(a)


if __name__ == "__main__":
    main()
