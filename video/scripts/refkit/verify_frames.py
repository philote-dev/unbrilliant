#!/usr/bin/env python3
"""Frame-exact verification for cut candidates (layer c of the house method).

`refkit.py pairs` and `vidkit.py verify` both seek by timestamp (`-ss`), which
cannot reliably resolve a one-frame discontinuity: the decoder may land a frame
either side. This tool decodes by frame *index* with `select='between(n,a,b)'`
so the frame labelled fN really is frame N.

Three uses:

    window  <video> <n0> <n1> [--out P] [--peak N]   labelled strip by frame index
    triplet <video> <t1,t2,...> [--span 3]           one row per candidate time
    cover   <video> <n0> <n1> [--luma 90]            per-frame dark-coverage, for
                                                     measuring wipes and washes

Classification the triplet sheet is meant to support:

    SHOT CUT   one-frame discontinuity, subject AND stage both replaced
    TRANSITION intermediate partial states exist; report its width in frames
    SWAP       one-frame change but the stage persists and the subject continues
               (a scale snap or a content swap, not a change of shot)
"""
import argparse
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont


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


def font(sz=15):
    for f in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf",
              "/System/Library/Fonts/Helvetica.ttc"):
        try:
            return ImageFont.truetype(f, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def draw_rows(rows, fps, out, w, h, peaks=()):
    """rows = list of (frames_array, base_index)."""
    cols = max(r[0].shape[0] for r in rows)
    pad = 24
    im = Image.new("RGB", (cols * w, len(rows) * (h + pad)), "#0a0a0a")
    dr = ImageDraw.Draw(im)
    fnt = font()
    for r, (fr, base) in enumerate(rows):
        for i in range(fr.shape[0]):
            n = base + i
            im.paste(Image.fromarray(fr[i]), (i * w, r * (h + pad)))
            hot = n in peaks
            dr.text((i * w + 5, r * (h + pad) + h + 5),
                    f"f{n}  {n / fps:.3f}s" + ("  PEAK" if hot else ""),
                    fill="#00ff9f" if hot else "#b0b0b0", font=fnt)
    im.save(out)
    print(f"wrote {out}  ({len(rows)} rows x {cols} frames)")


def cmd_window(a):
    m = probe(a.video)
    tw = a.width
    th = int(round(tw * m["h"] / m["w"]))
    fr, base = exact(a.video, a.n0, a.n1, tw, th)
    per = a.cols
    rows = [(fr[i:i + per], base + i) for i in range(0, fr.shape[0], per)]
    draw_rows(rows, m["fps"], a.out, tw, th, peaks={a.peak} if a.peak else set())


def cmd_triplet(a):
    m = probe(a.video)
    fps = m["fps"]
    tw = a.width
    th = int(round(tw * m["h"] / m["w"]))
    rows, peaks = [], set()
    for t in [float(x) for x in a.times.split(",")]:
        # cutscan reports t = (pk+1)/fps, so the "after" frame is round(t*fps).
        pk = int(round(t * fps))
        fr, base = exact(a.video, pk - a.span, pk + a.span, tw, th)
        rows.append((fr, base))
        peaks.add(pk)
    draw_rows(rows, fps, a.out, tw, th, peaks=peaks)


def cmd_cover(a):
    m = probe(a.video)
    fr, base = exact(a.video, a.n0, a.n1, 240, 135)
    print(f"# dark coverage (luma < {a.luma}), frames {base}-{base + fr.shape[0] - 1}")
    prev = None
    for i in range(fr.shape[0]):
        v = float((fr[i].mean(axis=2) < a.luma).mean())
        n = base + i
        rad = np.sqrt(max(v, 0.0))
        drad = "" if prev is None else f"  dR={rad - prev:+.3f}"
        print(f"  f{n}  {n / m['fps']:7.3f}s  cover={100 * v:6.2f}%  R~{rad:.3f}{drad}")
        prev = rad


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("window")
    s.add_argument("video")
    s.add_argument("n0", type=int)
    s.add_argument("n1", type=int)
    s.add_argument("--out", default="window.png")
    s.add_argument("--peak", type=int, default=0)
    s.add_argument("--cols", type=int, default=8)
    s.add_argument("--width", type=int, default=380)
    s.set_defaults(fn=cmd_window)

    s = sub.add_parser("triplet")
    s.add_argument("video")
    s.add_argument("times")
    s.add_argument("--span", type=int, default=3)
    s.add_argument("--out", default="triplet.png")
    s.add_argument("--width", type=int, default=380)
    s.set_defaults(fn=cmd_triplet)

    s = sub.add_parser("cover")
    s.add_argument("video")
    s.add_argument("n0", type=int)
    s.add_argument("n1", type=int)
    s.add_argument("--luma", type=float, default=90.0)
    s.set_defaults(fn=cmd_cover)

    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
