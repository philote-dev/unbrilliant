#!/usr/bin/env python3
"""Fit a moving marker's centroid across frames to a straight line.

Measures catalogue technique 5.17, the drift dial: a single bright marker
translating at a constant rate against a dark background. Decodes the
requested frames by exact index (timestamp seeking cannot reliably resolve
a one-frame discontinuity), thresholds on luma to isolate the marker, takes
its centroid along the chosen axis, and fits a line with numpy.polyfit.

Usage:

    python drift_fit.py <video> --frames <n0,n1,...> [--axis y] [--thresh 200] [--fps FPS]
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


def main():
    p = argparse.ArgumentParser()
    p.add_argument("video")
    p.add_argument("--frames", required=True,
                    help="comma-separated integer frame indices")
    p.add_argument("--axis", choices=("x", "y"), default="y")
    p.add_argument("--thresh", type=float, default=200.0)
    p.add_argument("--fps", type=float, default=None,
                    help="override the probed fps")
    a = p.parse_args()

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


if __name__ == "__main__":
    main()
