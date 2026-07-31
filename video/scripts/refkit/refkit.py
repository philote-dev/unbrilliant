#!/usr/bin/env python3
"""Reference-video analysis toolkit for the video production workshop.

Reads media from video/.reference-cache/<slug>/ (gitignored). Override the
location with the REFERENCE_CACHE environment variable. See README.md in this
folder for why ffmpeg scene detection is not trustworthy here. Commands:

  media   <slug>            contact sheet, review-960.mp4, stills/tNN.jpg
  blocks  <slug> [step]     dense per-block frame sheets for visual reading
  cuts    <slug>            MAD cut detection at native fps, ranked candidates
  pairs   <slug> t1,t2,...  before/after verification sheet for candidate cuts
  beats   <slug>            beat + motion/hold analysis at 20fps
  palette <slug>            global pixel-share palette from full-res frames
  probe   <slug> t x y w h  modal + mean colour of a region in a full-res frame
  topcols <slug> t          top colours of one full-res frame
  audio   <slug>            loudness, band energy, RMS envelope, tempo
  grid    <slug> t0 t1 n    ad-hoc labelled strip between two timestamps
"""

import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Reference media lives in the gitignored cache. Override with REFERENCE_CACHE.
CACHE = Path(
    os.environ.get(
        "REFERENCE_CACHE",
        Path(__file__).resolve().parents[2] / ".reference-cache",
    )
)


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def src(slug):
    return CACHE / slug / "source.mp4"


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def probe_meta(slug):
    p = src(slug)
    out = run([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,nb_frames",
        "-show_entries", "format=duration", "-of", "json", str(p),
    ]).stdout
    j = json.loads(out)
    st = j["streams"][0]
    num, den = st["r_frame_rate"].split("/")
    fps = float(num) / float(den)
    dur = float(j["format"]["duration"])
    return {
        "w": st["width"], "h": st["height"], "fps": fps, "dur": dur,
        "nb_frames": int(st.get("nb_frames") or round(dur * fps)),
    }


def gray_frames(slug, w, h, fps=None):
    """Decode the whole file to a (n, h, w) float32 grayscale array."""
    vf = f"scale={w}:{h}:flags=area"
    if fps:
        vf = f"fps={fps}," + vf
    cmd = ["ffmpeg", "-v", "error", "-i", str(src(slug)), "-vf", vf,
           "-pix_fmt", "gray", "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.uint8)
    n = a.size // (w * h)
    return a[: n * w * h].reshape(n, h, w).astype(np.float32)


def rgb_frames(slug, w, h, fps=None):
    vf = f"scale={w}:{h}:flags=area"
    if fps:
        vf = f"fps={fps}," + vf
    cmd = ["ffmpeg", "-v", "error", "-i", str(src(slug)), "-vf", vf,
           "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.uint8)
    n = a.size // (w * h * 3)
    return a[: n * w * h * 3].reshape(n, h, w, 3)


def still(slug, t, path=None, scale=None):
    """Extract one frame at time t. Full resolution PNG unless scale given."""
    path = path or (CACHE / slug / "_tmp.png")
    cmd = ["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(src(slug)),
           "-frames:v", "1"]
    if scale:
        cmd += ["-vf", f"scale={scale}"]
    cmd += ["-f", "image2", str(path)]
    subprocess.run(cmd, capture_output=True)
    return path


def rolling_median(x, k):
    pad = k // 2
    xp = np.pad(x, pad, mode="edge")
    win = np.lib.stride_tricks.sliding_window_view(xp, k)
    return np.median(win, axis=-1)


def font(size):
    for f in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf",
              "/System/Library/Fonts/Helvetica.ttc"):
        if Path(f).exists():
            try:
                return ImageFont.truetype(f, size)
            except Exception:
                pass
    return ImageFont.load_default()


def label_sheet(tiles, cols, tile_w, out, pad=6, label_h=22):
    """tiles = list of (PIL.Image, caption)."""
    tw = tile_w
    th = int(round(tw * tiles[0][0].height / tiles[0][0].width))
    rows = (len(tiles) + cols - 1) // cols
    W = cols * tw + (cols + 1) * pad
    H = rows * (th + label_h) + (rows + 1) * pad
    sheet = Image.new("RGB", (W, H), (18, 18, 20))
    d = ImageDraw.Draw(sheet)
    fnt = font(14)
    for i, (im, cap) in enumerate(tiles):
        r, c = divmod(i, cols)
        x = pad + c * (tw + pad)
        y = pad + r * (th + label_h + pad)
        sheet.paste(im.resize((tw, th), Image.LANCZOS), (x, y))
        d.text((x + 3, y + th + 3), cap, fill=(235, 235, 235), font=fnt)
    sheet.save(out)
    return out


def frames_at(slug, times, width):
    """Decode a list of timestamps at the given tile width (fast seek)."""
    out = []
    tmp = CACHE / slug / "_tile.png"
    for t in times:
        still(slug, t, tmp, scale=f"{width}:-1")
        if tmp.exists():
            out.append(Image.open(tmp).convert("RGB").copy())
        else:
            out.append(Image.new("RGB", (width, int(width * 9 / 16))))
    if tmp.exists():
        tmp.unlink()
    return out


def hexs(c):
    return "#%02X%02X%02X" % tuple(int(v) for v in c)


# --------------------------------------------------------------------------
# commands
# --------------------------------------------------------------------------

def cmd_media(slug):
    m = probe_meta(slug)
    d = CACHE / slug
    (d / "stills").mkdir(parents=True, exist_ok=True)

    step = 2 if m["dur"] <= 180 else 4
    times = list(np.arange(0, m["dur"], step))
    if m["dur"] - times[-1] > 0.5:
        times.append(round(m["dur"] - 0.15, 2))
    for t in times:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(src(slug)),
             "-frames:v", "1", "-q:v", "2", "-vf", "scale=960:-1",
             str(d / "stills" / f"t{int(round(t)):02d}.jpg")],
            capture_output=True)

    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(src(slug)), "-vf", "scale=960:-2",
         "-c:v", "libx264", "-crf", "26", "-preset", "veryfast",
         "-c:a", "aac", "-b:a", "96k", str(d / "review-960.mp4")],
        capture_output=True)

    n = 40
    cs_times = list(np.linspace(0.2, max(0.3, m["dur"] - 0.3), n))
    ims = frames_at(slug, cs_times, 320)
    tiles = [(im, f"{t:6.2f}s") for im, t in zip(ims, cs_times)]
    label_sheet(tiles, 8, 300, d / "contact-sheet.png")

    print(json.dumps({"meta": m, "stills": len(times), "step": step}, indent=2))


def cmd_blocks(slug, step=0.75, block=12.0):
    m = probe_meta(slug)
    d = CACHE / slug / "analysis"
    d.mkdir(parents=True, exist_ok=True)
    t = 0.0
    idx = 0
    while t < m["dur"]:
        end = min(t + block, m["dur"])
        times = list(np.arange(t, end, step))
        ims = frames_at(slug, times, 380)
        tiles = [(im, f"{x:6.2f}s") for im, x in zip(ims, times)]
        label_sheet(tiles, 4, 360, d / f"blk{idx:02d}.png")
        print(f"blk{idx:02d}.png  {t:.2f}-{end:.2f}s  ({len(times)} frames)")
        t = end
        idx += 1


def cmd_cuts(slug, top=40):
    m = probe_meta(slug)
    f = gray_frames(slug, 96, 54)
    fps = m["fps"]
    d = np.abs(np.diff(f, axis=0)).mean(axis=(1, 2))
    med = rolling_median(d, 15)
    ratio = d / np.maximum(med, 0.4)
    score = d * np.minimum(ratio, 200)

    order = np.argsort(-score)[: top * 4]
    picked = []
    for i in sorted(order):
        if any(abs(i - j) < max(2, int(fps * 0.15)) for j in picked):
            # keep the stronger of the two
            for k, j in enumerate(picked):
                if abs(i - j) < max(2, int(fps * 0.15)):
                    if score[i] > score[j]:
                        picked[k] = i
                    break
            continue
        picked.append(i)
    picked = sorted(picked, key=lambda i: -score[i])[:top]

    rows = []
    for i in sorted(picked):
        rows.append({
            "t": round((i + 1) / fps, 3),
            "frame": int(i + 1),
            "mad": round(float(d[i]), 2),
            "ratio": round(float(ratio[i]), 1),
            "score": round(float(score[i]), 1),
        })
    stats = {
        "fps": round(fps, 4), "dur": round(m["dur"], 3),
        "size": f'{m["w"]}x{m["h"]}',
        "mad_mean": round(float(d.mean()), 2),
        "mad_p50": round(float(np.percentile(d, 50)), 2),
        "mad_p99": round(float(np.percentile(d, 99)), 2),
        "mad_max": round(float(d.max()), 2),
    }
    out = {"stats": stats, "candidates": rows}
    (CACHE / slug / "cuts.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


def cmd_pairs(slug, tlist):
    """Verification sheet: frame just before and just after each candidate."""
    m = probe_meta(slug)
    dt = 1.0 / m["fps"]
    d = CACHE / slug / "analysis"
    d.mkdir(parents=True, exist_ok=True)
    times = []
    caps = []
    for t in tlist:
        times += [max(0, t - 2.5 * dt), min(m["dur"] - dt, t + 1.5 * dt)]
        caps += [f"{t:.2f} BEFORE", f"{t:.2f} AFTER"]
    ims = frames_at(slug, times, 340)
    name = d / f"cutcheck-{int(tlist[0]*100)}.png"
    label_sheet(list(zip(ims, caps)), 4, 320, name)
    print(name)


def cmd_beats(slug, fps=20.0):
    m = probe_meta(slug)
    f = gray_frames(slug, 96, 54, fps=fps)
    n = len(f)
    d = np.abs(np.diff(f, axis=0)).mean(axis=(1, 2))
    dur = n / fps

    # motion vs hold: threshold on a lightly smoothed signal
    k = 3
    sm = np.convolve(d, np.ones(k) / k, mode="same")
    thr = max(1.0, float(np.percentile(sm, 25)) * 2.0, float(sm.mean()) * 0.25)
    moving = sm > thr
    # close 1-sample gaps
    for i in range(1, len(moving) - 1):
        if not moving[i] and moving[i - 1] and moving[i + 1]:
            moving[i] = True

    segs = []
    s = 0
    for i in range(1, len(moving)):
        if moving[i] != moving[s]:
            segs.append((bool(moving[s]), s / fps, i / fps))
            s = i
    segs.append((bool(moving[s]), s / fps, len(moving) / fps))
    mv = [(a, b) for st, a, b in segs if st]
    hd = [(a, b) for st, a, b in segs if not st]
    mv_t = sum(b - a for a, b in mv)

    # beats: prominent local maxima of d, minimum 0.4s apart
    mind = int(round(0.4 * fps))
    cand = []
    for i in range(1, len(d) - 1):
        if d[i] >= d[i - 1] and d[i] > d[i + 1] and d[i] > thr:
            cand.append(i)
    cand.sort(key=lambda i: -d[i])
    keep = []
    for i in cand:
        if all(abs(i - j) >= mind for j in keep):
            keep.append(i)
    keep.sort()
    bt = [round(i / fps, 2) for i in keep]
    gaps = np.diff([0.0] + bt + [round(dur, 2)])
    gaps = np.array([g for g in gaps if g > 0.001])

    win = 10.0
    dens = []
    t = 0.0
    while t < dur:
        dens.append(int(sum(1 for x in bt if t <= x < t + win)))
        t += win

    out = {
        "dur": round(dur, 2), "analysis_fps": fps,
        "beats": len(bt) + 1,
        "beat_times": bt,
        "beat_gaps": [round(float(g), 2) for g in gaps],
        "avg_beat": round(float(gaps.mean()), 2),
        "median_beat": round(float(np.median(gaps)), 2),
        "min_beat": round(float(gaps.min()), 2),
        "max_beat": round(float(gaps.max()), 2),
        "beats_per_sec": round(len(gaps) / dur, 2),
        "motion_pct": round(100 * mv_t / dur, 1),
        "move_segments": len(mv),
        "avg_move": round(float(np.mean([b - a for a, b in mv])), 2) if mv else 0,
        "hold_segments": len(hd),
        "avg_hold": round(float(np.mean([b - a for a, b in hd])), 2) if hd else 0,
        "longest_holds": sorted(
            [(round(a, 2), round(b - a, 2)) for a, b in hd], key=lambda x: -x[1])[:8],
        "density_per_10s": dens,
        "threshold": round(thr, 2),
    }
    (CACHE / slug / "beats.json").write_text(json.dumps(out, indent=1))
    pr = dict(out)
    pr.pop("beat_times")
    pr.pop("beat_gaps")
    print(json.dumps(pr, indent=1))
    print("beat_times:", bt)
    print("beat_gaps:", out["beat_gaps"])


def cmd_palette(slug, fps=1.0):
    """Pixel-share palette. Full-res decode, nearest-neighbour subsample only."""
    m = probe_meta(slug)
    # full-resolution frames at `fps`, subsampled by pixel stride (no blending)
    cmd = ["ffmpeg", "-v", "error", "-i", str(src(slug)),
           "-vf", f"fps={fps}", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True).stdout
    W, H = m["w"], m["h"]
    a = np.frombuffer(raw, dtype=np.uint8)
    n = a.size // (W * H * 3)
    a = a[: n * W * H * 3].reshape(n, H, W, 3)
    step = max(1, W // 160)
    px = a[:, ::step, ::step, :].reshape(-1, 3)

    q = (px // 16) * 16 + 8          # 16-level quantisation, bin centre
    key = q[:, 0].astype(np.int32) * 65536 + q[:, 1].astype(np.int32) * 256 + q[:, 2]
    uk, cnt = np.unique(key, return_counts=True)
    order = np.argsort(-cnt)[:16]
    total = key.size
    buckets = []
    for i in order:
        k = uk[i]
        c = np.array([(k >> 16) & 255, (k >> 8) & 255, k & 255])
        sel = key == uk[i]
        mean = px[sel].mean(axis=0)
        buckets.append({
            "bin_hex": hexs(c), "mean_hex": hexs(np.round(mean)),
            "share_pct": round(100 * float(cnt[i]) / total, 2),
        })
    out = {"frames": n, "px_per_frame": px.shape[0] // n, "buckets": buckets}
    (CACHE / slug / "palette.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


def cmd_probe_region(slug, t, x, y, w, h):
    p = still(slug, t, CACHE / slug / "_full.png")
    im = np.array(Image.open(p).convert("RGB"))
    reg = im[y:y + h, x:x + w].reshape(-1, 3)
    q = (reg // 8) * 8 + 4
    key = q[:, 0].astype(np.int32) * 65536 + q[:, 1].astype(np.int32) * 256 + q[:, 2]
    uk, cnt = np.unique(key, return_counts=True)
    i = int(np.argmax(cnt))
    sel = key == uk[i]
    print(json.dumps({
        "t": t, "region": [x, y, w, h], "frame_size": list(im.shape[1::-1]),
        "modal_hex": hexs(np.round(reg[sel].mean(axis=0))),
        "modal_share_pct": round(100 * float(cnt[i]) / key.size, 1),
        "mean_hex": hexs(np.round(reg.mean(axis=0))),
        "min_hex": hexs(reg.min(axis=0)), "max_hex": hexs(reg.max(axis=0)),
    }, indent=1))
    p.unlink(missing_ok=True)


def cmd_topcols(slug, t, k=10):
    p = still(slug, t, CACHE / slug / "_full.png")
    im = np.array(Image.open(p).convert("RGB"))
    st = max(1, im.shape[1] // 300)
    px = im[::st, ::st].reshape(-1, 3)
    q = (px // 12) * 12 + 6
    key = q[:, 0].astype(np.int32) * 65536 + q[:, 1].astype(np.int32) * 256 + q[:, 2]
    uk, cnt = np.unique(key, return_counts=True)
    order = np.argsort(-cnt)[:k]
    rows = []
    for i in order:
        sel = key == uk[i]
        rows.append({"hex": hexs(np.round(px[sel].mean(axis=0))),
                     "share_pct": round(100 * float(cnt[i]) / key.size, 1)})
    # most saturated mass
    mx = px.max(axis=1).astype(np.int32)
    mn = px.min(axis=1).astype(np.int32)
    sat = mx - mn
    hi = px[sat > np.percentile(sat, 99.5)]
    print(json.dumps({"t": t, "size": list(im.shape[1::-1]), "top": rows,
                      "most_saturated_hex": hexs(np.round(hi.mean(axis=0))) if len(hi) else None},
                     indent=1))
    p.unlink(missing_ok=True)


def cmd_audio(slug):
    p = src(slug)
    eb = run(["ffmpeg", "-v", "info", "-i", str(p), "-af", "ebur128=peak=true",
              "-f", "null", "-"]).stderr
    tail = [ln.strip() for ln in eb.splitlines()[-14:]]

    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", "16000",
         "-f", "f32le", "-"], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.float32)
    if x.size == 0:
        print(json.dumps({"audio": "none"}))
        return
    sr = 16000
    win = 1024
    hop = 256
    nf = (len(x) - win) // hop
    frames = np.lib.stride_tricks.as_strided(
        x, shape=(nf, win), strides=(x.strides[0] * hop, x.strides[0])).copy()
    frames *= np.hanning(win)
    S = np.abs(np.fft.rfft(frames, axis=1))
    freqs = np.fft.rfftfreq(win, 1 / sr)

    def band(lo, hi):
        m = (freqs >= lo) & (freqs < hi)
        return S[:, m].mean(axis=1)

    low = band(20, 160).mean()
    speech = band(300, 3400).mean()

    env = np.sqrt((frames ** 2).mean(axis=1))
    fr_rate = sr / hop
    e = env - env.mean()
    E = np.abs(np.fft.rfft(e))
    ef = np.fft.rfftfreq(len(e), 1 / fr_rate)
    syl = E[(ef > 2.5) & (ef < 8)].mean()
    base = E[(ef > 0.2) & (ef < 1.0)].mean()

    # 1s RMS envelope
    sec = int(sr)
    ns = len(x) // sec
    rms = [20 * np.log10(max(1e-7, float(np.sqrt((x[i * sec:(i + 1) * sec] ** 2).mean()))))
           for i in range(ns)]

    # tempo from onset autocorrelation
    on = np.maximum(0, np.diff(env))
    on = on - on.mean()
    ac = np.correlate(on, on, mode="full")[len(on) - 1:]
    lo_l, hi_l = int(fr_rate * 60 / 200), int(fr_rate * 60 / 50)
    seg = ac[lo_l:hi_l]
    bpm = None
    if len(seg):
        lag = int(np.argmax(seg)) + lo_l
        bpm = round(60 * fr_rate / lag, 1)

    out = {
        "low_over_speech": round(float(low / max(speech, 1e-9)), 2),
        "syllable_mod_ratio": round(float(syl / max(base, 1e-9)), 2),
        "rms_1s_dbfs": [round(v, 1) for v in rms],
        "tempo_bpm_est": bpm,
        "ebur128_tail": tail,
    }
    (CACHE / slug / "audio.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


def cmd_grid(slug, t0, t1, n, cols=4, width=380):
    d = CACHE / slug / "analysis"
    d.mkdir(parents=True, exist_ok=True)
    times = list(np.linspace(t0, t1, int(n)))
    ims = frames_at(slug, times, width)
    name = d / f"grid-{t0:.2f}-{t1:.2f}.png"
    label_sheet([(im, f"{t:6.2f}s") for im, t in zip(ims, times)], cols, width - 20, name)
    print(name)


CMDS = {
    "media": lambda a: cmd_media(a[0]),
    "blocks": lambda a: cmd_blocks(a[0], float(a[1]) if len(a) > 1 else 0.75,
                                   float(a[2]) if len(a) > 2 else 12.0),
    "cuts": lambda a: cmd_cuts(a[0], int(a[1]) if len(a) > 1 else 40),
    "pairs": lambda a: cmd_pairs(a[0], [float(x) for x in a[1].split(",")]),
    "beats": lambda a: cmd_beats(a[0], float(a[1]) if len(a) > 1 else 20.0),
    "palette": lambda a: cmd_palette(a[0], float(a[1]) if len(a) > 1 else 1.0),
    "probe": lambda a: cmd_probe_region(a[0], float(a[1]), *[int(v) for v in a[2:6]]),
    "topcols": lambda a: cmd_topcols(a[0], float(a[1]), int(a[2]) if len(a) > 2 else 10),
    "audio": lambda a: cmd_audio(a[0]),
    "grid": lambda a: cmd_grid(a[0], float(a[1]), float(a[2]), int(a[3]),
                               int(a[4]) if len(a) > 4 else 4),
}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in CMDS:
        print(__doc__)
        sys.exit(1)
    CMDS[sys.argv[1]](sys.argv[2:])
