#!/usr/bin/env python3
"""Reference-video analysis toolkit.

Cut detection, motion/hold profiling, beat peak-picking, full-resolution palette
sampling, and audio band analysis. Built for the reference workshop.

Usage:
    python vidkit.py probe   <video>
    python vidkit.py cuts    <video> [--abs N] [--ratio N] [--top N]
    python vidkit.py motion  <video> [--thresh N]
    python vidkit.py beats   <video> [--thresh N] [--minsep S]
    python vidkit.py palette <video> [--fps F] [--n N]
    python vidkit.py px      <video> --t T --box x,y,w,h
    python vidkit.py audio   <video>
"""
import argparse
import json
import subprocess
import sys
import numpy as np


def probe(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json",
         "-show_streams", "-show_format", path],
        capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    v = next(s for s in d["streams"] if s["codec_type"] == "video")
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    num, den = v["r_frame_rate"].split("/")
    fps = float(num) / float(den)
    dur = float(d["format"]["duration"])
    nb = int(v.get("nb_frames") or round(dur * fps))
    return {
        "path": path, "w": v["width"], "h": v["height"], "fps": fps,
        "duration": dur, "nb_frames": nb, "vcodec": v["codec_name"],
        "acodec": a["codec_name"] if a else None,
        "asr": int(a["sample_rate"]) if a else None,
        "achannels": a["channels"] if a else None,
    }


def gray_frames(path, w=96, h=54):
    """All frames as downscaled grayscale. Area-averaged (box) for stability."""
    cmd = ["ffmpeg", "-v", "error", "-i", path,
           "-vf", f"scale={w}:{h}:flags=area,format=gray",
           "-f", "rawvideo", "-pix_fmt", "gray", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (w * h)
    return np.frombuffer(raw[:n * w * h], dtype=np.uint8).reshape(n, h, w).astype(np.int16)


def rgb_frames(path, fps, w=480, h=270):
    """Point-sampled (nearest) RGB frames. Nearest keeps exact source colors."""
    cmd = ["ffmpeg", "-v", "error", "-i", path,
           "-vf", f"fps={fps},scale={w}:{h}:flags=neighbor",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (w * h * 3)
    return np.frombuffer(raw[:n * w * h * 3], dtype=np.uint8).reshape(n, h, w, 3)


def diff_signal(g):
    """Consecutive-frame mean absolute difference, plus a histogram distance
    that survives same-luma cuts."""
    d = np.abs(np.diff(g.astype(np.int16), axis=0)).mean(axis=(1, 2))
    # 32-bin luma histogram chi-square between consecutive frames
    bins = (g >> 3).reshape(g.shape[0], -1)
    hists = np.stack([np.bincount(b, minlength=32) for b in bins]).astype(np.float64)
    hists /= hists.sum(axis=1, keepdims=True)
    hd = 0.5 * np.abs(np.diff(hists, axis=0)).sum(axis=1)  # 0..1
    return d, hd


def local_median(d, half=15):
    n = len(d)
    out = np.empty(n)
    for i in range(n):
        lo, hi = max(0, i - half), min(n, i + half + 1)
        out[i] = np.median(d[lo:hi])
    return out


def nms(cands, scores, minsep_frames):
    """Keep the strongest event in each cluster of nearby candidates."""
    keep = []
    for i in sorted(cands, key=lambda j: -scores[j]):
        if all(abs(i - j) >= minsep_frames for j in keep):
            keep.append(i)
    return sorted(keep)


def cmd_cuts(a):
    info = probe(a.video)
    g = gray_frames(a.video)
    d, hd = diff_signal(g)
    lm = local_median(d, half=a.win)
    ratio = d / np.maximum(lm, 0.4)
    fps = info["fps"]
    idx = np.arange(1, len(d) + 1)
    print(f"# {info['path']}  {info['duration']:.2f}s  {fps:.3f}fps  "
          f"{info['w']}x{info['h']}  {info['nb_frames']} frames")
    print(f"{'t':>8} {'frame':>7} {'MAD':>7} {'ratio':>8} {'histD':>7} {'flag':>5}")
    order = np.argsort(-d)[:a.top]
    for i in sorted(order):
        flag = "CUT" if (d[i] > a.abs_ and ratio[i] > a.ratio) else ""
        print(f"{idx[i]/fps:8.3f} {idx[i]:7d} {d[i]:7.2f} {ratio[i]:8.2f} "
              f"{hd[i]:7.3f} {flag:>5}")
    raw = [i for i in range(len(d)) if d[i] > a.abs_ and ratio[i] > a.ratio]
    sel = nms(raw, d, max(1, int(round(a.nms * fps))))
    print(f"\n## {len(sel)} cuts after NMS  (abs>{a.abs_} ratio>{a.ratio} "
          f"win={a.win} nms={a.nms}s; {len(raw)} raw events)")
    times = [idx[i] / fps for i in sel]
    print("times = " + ", ".join(f"{t:.3f}" for t in times))
    print("scores = " + ", ".join(f"{d[i]:.0f}/{ratio[i]:.0f}" for i in sel))
    if sel:
        bounds = [0.0] + times + [info["duration"]]
        lens = np.diff(bounds)
        print(f"shots={len(lens)} mean={lens.mean():.2f} median={np.median(lens):.2f} "
              f"min={lens.min():.2f} max={lens.max():.2f}")
        print("shot_lengths = " + ", ".join(f"{x:.2f}" for x in lens))
        win = 10.0
        nb = int(np.ceil(info["duration"] / win))
        dens = [sum(1 for t in times if i*win <= t < (i+1)*win) for i in range(nb)]
        print("cuts per 10s window: " + ", ".join(str(x) for x in dens))


def cmd_cutscan(a):
    """Candidates plus event width. Width 1-2 = hard cut, 3+ = fast transition.

    A hard cut is a single-frame discontinuity. Any transition, however quick,
    spans several frames. Width is the run of consecutive frames staying above
    both 35% of the local peak and 2.5x the local median difference.
    """
    info = probe(a.video)
    fps = info["fps"]
    g = gray_frames(a.video)
    d, hd = diff_signal(g)
    lm = local_median(d)
    ratio = d / np.maximum(lm, 0.4)
    raw = [i for i in range(len(d)) if d[i] > a.abs_ and ratio[i] > a.ratio]
    sel = nms(raw, d, max(1, int(round(0.25 * fps))))
    print(f"# {info['path']}  {info['duration']:.2f}s  {fps:.3f}fps  "
          f"{info['w']}x{info['h']}")
    print(f"# scan abs>{a.abs_} ratio>{a.ratio}: {len(raw)} raw, {len(sel)} after NMS")
    print(f"{'t':>8} {'MAD':>7} {'ratio':>7} {'histD':>6} {'width':>6}  verdict")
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
        v = "CUT" if w <= 2 else ("cut?" if w <= 4 else "transition")
        (cuts if w <= 2 else trans).append(t)
        print(f"{t:8.3f} {d[pk]:7.1f} {ratio[pk]:7.1f} {hd[pk]:6.3f} {w:6d}  {v}")
    print(f"\n## {len(cuts)} width<=2 cuts (verify each by eye before trusting)")
    print("cuts = " + ", ".join(f"{t:.3f}" for t in cuts))
    if cuts:
        b = [0.0] + cuts + [info["duration"]]
        L = np.diff(b)
        print(f"shots={len(L)} mean={L.mean():.2f} median={np.median(L):.2f} "
              f"min={L.min():.2f} max={L.max():.2f}")
        print("shot_lengths = " + ", ".join(f"{x:.2f}" for x in L))
        win = 10.0
        nb = int(np.ceil(info["duration"] / win))
        print("cuts per 10s: " + ", ".join(
            str(sum(1 for t in cuts if i*win <= t < (i+1)*win)) for i in range(nb)))
    print(f"\n## {len(trans)} width>2 events (fast transitions, not cuts)")
    print("transitions = " + ", ".join(f"{t:.3f}" for t in trans))


def cmd_verify(a):
    """Render before/after frame pairs around candidate times into one strip."""
    from PIL import Image
    info = probe(a.video)
    fps = info["fps"]
    ts = [float(x) for x in a.times.split(",")]
    tw, th = 320, 180
    im = Image.new("RGB", (tw * 2, th * len(ts)), "black")
    for r, t in enumerate(ts):
        for c, tt in enumerate([t - 2.0 / fps, t + 2.0 / fps]):
            raw = subprocess.run(
                ["ffmpeg", "-v", "error", "-ss", f"{max(tt,0):.4f}", "-i", a.video,
                 "-frames:v", "1", "-vf", f"scale={tw}:{th}", "-f", "rawvideo",
                 "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
            if len(raw) >= tw * th * 3:
                arr = np.frombuffer(raw[:tw*th*3], dtype=np.uint8).reshape(th, tw, 3)
                im.paste(Image.fromarray(arr), (c * tw, r * th))
    im.save(a.out)
    print(f"wrote {a.out}  ({len(ts)} rows, left=before right=after)")


def cmd_motion(a):
    info = probe(a.video)
    g = gray_frames(a.video)
    d, _ = diff_signal(g)
    fps = info["fps"]
    k = max(1, int(round(fps * a.smooth)))
    sm = np.convolve(d, np.ones(k) / k, mode="same")
    moving = sm > a.thresh
    # drop segments shorter than minseg by flipping them into their neighbours
    minf = max(1, int(round(a.minseg * fps)))
    i = 0
    while i < len(moving):
        j = i
        while j < len(moving) and moving[j] == moving[i]:
            j += 1
        if j - i < minf and i > 0:
            moving[i:j] = moving[i - 1]
        i = j
    runs, cur, start = [], moving[0], 0
    for i in range(1, len(moving)):
        if moving[i] != cur:
            runs.append((cur, start / fps, i / fps))
            cur, start = moving[i], i
    runs.append((cur, start / fps, len(moving) / fps))
    mv = [(s, e) for f, s, e in runs if f]
    hd = [(s, e) for f, s, e in runs if not f]
    mvl = np.array([e - s for s, e in mv]) if mv else np.array([0.0])
    hdl = np.array([e - s for s, e in hd]) if hd else np.array([0.0])
    tot = info["duration"]
    print(f"thresh={a.thresh}  duration={tot:.2f}s")
    print(f"MOTION: {len(mv)} segments, {mvl.sum():.2f}s "
          f"({100*mvl.sum()/tot:.1f}%), mean {mvl.mean():.2f}s")
    print(f"HOLD:   {len(hd)} segments, {hdl.sum():.2f}s "
          f"({100*hdl.sum()/tot:.1f}%), mean {hdl.mean():.2f}s")
    print(f"longest holds: " + ", ".join(
        f"{s:.1f}-{e:.1f}({e-s:.1f}s)" for s, e in sorted(hd, key=lambda x: x[1]-x[0], reverse=True)[:8]))


def cmd_beats(a):
    info = probe(a.video)
    g = gray_frames(a.video)
    d, _ = diff_signal(g)
    fps = info["fps"]
    k = max(1, int(round(fps * 0.13)))
    sm = np.convolve(d, np.ones(k) / k, mode="same")
    minsep = int(round(a.minsep * fps))
    peaks = []
    i = 1
    while i < len(sm) - 1:
        if sm[i] >= sm[i-1] and sm[i] >= sm[i+1] and sm[i] > a.thresh:
            if not peaks or i - peaks[-1] >= minsep:
                peaks.append(i)
            elif sm[i] > sm[peaks[-1]]:
                peaks[-1] = i
        i += 1
    times = [p / fps for p in peaks]
    bounds = [0.0] + times + [info["duration"]]
    lens = np.diff(bounds)
    print(f"thresh={a.thresh} minsep={a.minsep}s")
    print(f"beats={len(lens)}  mean={lens.mean():.2f}  median={np.median(lens):.2f}  "
          f"min={lens.min():.2f}  max={lens.max():.2f}  bps={len(lens)/info['duration']:.2f}")
    print("boundaries = " + ", ".join(f"{t:.2f}" for t in times))
    print("beat_lengths = " + ", ".join(f"{x:.2f}" for x in lens))
    # density per 10s
    win = 10.0
    nb = int(np.ceil(info["duration"] / win))
    dens = [sum(1 for t in times if i*win <= t < (i+1)*win) for i in range(nb)]
    print("beats per 10s window: " + ", ".join(str(x) for x in dens))


def cmd_strip(a):
    """Timestamped frame grid over a range. The main reading instrument."""
    from PIL import Image, ImageDraw
    ts = list(np.arange(a.start, a.end + 1e-6, a.step))
    cols = a.cols
    rows = int(np.ceil(len(ts) / cols))
    tw = a.width
    info = probe(a.video)
    th = int(round(tw * info["h"] / info["w"]))
    pad = 16
    im = Image.new("RGB", (cols * tw, rows * (th + pad)), "#0a0a0a")
    dr = ImageDraw.Draw(im)
    for i, t in enumerate(ts):
        r, c = divmod(i, cols)
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-ss", f"{t:.4f}", "-i", a.video, "-frames:v", "1",
             "-vf", f"scale={tw}:{th}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
            capture_output=True).stdout
        if len(raw) >= tw * th * 3:
            arr = np.frombuffer(raw[:tw*th*3], dtype=np.uint8).reshape(th, tw, 3)
            im.paste(Image.fromarray(arr), (c * tw, r * (th + pad)))
        dr.text((c * tw + 4, r * (th + pad) + th + 3), f"{t:.2f}s", fill="#00ff9f")
    im.save(a.out)
    print(f"wrote {a.out}  {len(ts)} frames {a.start}-{a.end} step {a.step}s")


def cmd_palette(a):
    info = probe(a.video)
    fr = rgb_frames(a.video, a.fps)
    q = (fr.astype(np.uint16) >> 4)  # 16 levels/channel
    key = (q[..., 0] << 8) | (q[..., 1] << 4) | q[..., 2]
    flat = key.reshape(-1)
    cnt = np.bincount(flat, minlength=4096)
    tot = flat.size
    order = np.argsort(-cnt)[:a.n]
    print(f"# {info['path']}  frames sampled={fr.shape[0]} @ {a.fps}fps  "
          f"point-sampled {fr.shape[2]}x{fr.shape[1]}")
    print(f"{'share%':>7}  {'bucket':>8}  {'mean hex':>9}   rgb")
    for b in order:
        if cnt[b] == 0:
            continue
        mask = flat == b
        px = fr.reshape(-1, 3)[mask]
        m = px.mean(axis=0).round().astype(int)
        print(f"{100*cnt[b]/tot:7.2f}  {b:8d}  #{m[0]:02X}{m[1]:02X}{m[2]:02X}   {tuple(m)}")


def cmd_px(a):
    """Sample a box from a full-resolution frame. Reports modal + mean color."""
    info = probe(a.video)
    W, H = info["w"], info["h"]
    cmd = ["ffmpeg", "-v", "error", "-ss", str(a.t), "-i", a.video, "-frames:v", "1",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    img = np.frombuffer(raw[:W*H*3], dtype=np.uint8).reshape(H, W, 3)
    for box in a.box:
        x, y, w, h = [int(v) for v in box.split(",")]
        reg = img[y:y+h, x:x+w].reshape(-1, 3)
        q = (reg.astype(np.uint16) >> 3)
        key = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
        cnt = np.bincount(key)
        mode = int(np.argmax(cnt))
        mpx = reg[key == mode]
        mo = mpx.mean(axis=0).round().astype(int)
        me = reg.mean(axis=0).round().astype(int)
        # brightest and most saturated within region
        lum = reg.astype(int).sum(axis=1)
        br = reg[int(np.argmax(lum))]
        sat = reg.astype(int).max(axis=1) - reg.astype(int).min(axis=1)
        sa = reg[int(np.argmax(sat))]
        print(f"t={a.t} box={box}  modal=#{mo[0]:02X}{mo[1]:02X}{mo[2]:02X} "
              f"({100*cnt[mode]/len(reg):.0f}%)  mean=#{me[0]:02X}{me[1]:02X}{me[2]:02X}  "
              f"brightest=#{br[0]:02X}{br[1]:02X}{br[2]:02X}  "
              f"mostsat=#{sa[0]:02X}{sa[1]:02X}{sa[2]:02X}")


def cmd_hues(a):
    """Dominant saturated hues in a full-resolution frame, binned by hue."""
    info = probe(a.video)
    W, H = info["w"], info["h"]
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(a.t), "-i", a.video, "-frames:v", "1",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    img = np.frombuffer(raw[:W*H*3], dtype=np.uint8).reshape(H, W, 3)
    px = img.reshape(-1, 3).astype(np.int16)
    mx, mn = px.max(axis=1), px.min(axis=1)
    chroma = mx - mn
    keep = (chroma >= a.minchroma) & (mx >= a.minval)
    sel = px[keep]
    print(f"t={a.t}  {100*keep.mean():.2f}% of pixels have chroma>={a.minchroma} "
          f"and value>={a.minval}")
    if len(sel) == 0:
        return
    r, g, b = sel[:, 0].astype(float), sel[:, 1].astype(float), sel[:, 2].astype(float)
    mxf, mnf = sel.max(axis=1).astype(float), sel.min(axis=1).astype(float)
    c = mxf - mnf
    h = np.zeros(len(sel))
    m = (mxf == r)
    h[m] = (60 * ((g[m] - b[m]) / c[m])) % 360
    m = (mxf == g) & (mxf != r)
    h[m] = 60 * ((b[m] - r[m]) / c[m]) + 120
    m = (mxf == b) & (mxf != r) & (mxf != g)
    h[m] = 60 * ((r[m] - g[m]) / c[m]) + 240
    bins = (h / 30).astype(int) % 12
    names = ["red", "orange", "yellow", "chartreuse", "green", "spring",
             "cyan", "azure", "blue", "violet", "magenta", "rose"]
    tot = len(px)
    print(f"{'hue bin':>12} {'frame%':>7}  {'modal':>8}  {'brightest':>10}  {'peak-chroma':>12}")
    for i in range(12):
        m = bins == i
        n = int(m.sum())
        if n < tot * a.minshare:
            continue
        s = sel[m]
        q = (s.astype(np.uint16) >> 3)
        key = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
        mo = s[key == int(np.argmax(np.bincount(key)))].mean(axis=0).round().astype(int)
        br = s[int(np.argmax(s.astype(int).sum(axis=1)))]
        pc = s[int(np.argmax(s.max(axis=1).astype(int) - s.min(axis=1).astype(int)))]
        print(f"{names[i]:>12} {100*n/tot:7.3f}  #{mo[0]:02X}{mo[1]:02X}{mo[2]:02X}  "
              f"   #{br[0]:02X}{br[1]:02X}{br[2]:02X}     #{pc[0]:02X}{pc[1]:02X}{pc[2]:02X}")


def cmd_audio(a):
    info = probe(a.video)
    if not info["acodec"]:
        print("no audio stream")
        return
    sr = 16000
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", a.video, "-ac", "1", "-ar", str(sr),
         "-f", "s16le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    n = len(x)
    print(f"samples={n} ({n/sr:.2f}s @ {sr}Hz mono)")
    # band energy via STFT
    win = 1024
    hop = 512
    nfr = (n - win) // hop
    w = np.hanning(win)
    frames = np.lib.stride_tricks.sliding_window_view(x, win)[::hop][:nfr] * w
    S = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    freqs = np.fft.rfftfreq(win, 1 / sr)
    def band(lo, hi):
        m = (freqs >= lo) & (freqs < hi)
        return S[:, m].mean(axis=1)
    bass, speech, high = band(20, 160), band(300, 3400), band(4000, 8000)
    print(f"band mean: bass(20-160)={bass.mean():.3e} speech(300-3400)={speech.mean():.3e} "
          f"high(4k-8k)={high.mean():.3e}")
    print(f"bass/speech ratio = {bass.mean()/max(speech.mean(),1e-12):.2f}  "
          f"(>>1 suggests music bed; ~1-3 with 4Hz modulation suggests speech)")
    # speech-rate amplitude modulation: 2-8Hz energy in the speech-band envelope
    env = np.sqrt(speech)
    env = env - env.mean()
    efps = sr / hop
    E = np.abs(np.fft.rfft(env))
    ef = np.fft.rfftfreq(len(env), 1 / efps)
    m28 = (ef >= 2) & (ef <= 8)
    m1020 = (ef >= 10) & (ef <= 20)
    print(f"speech-envelope 2-8Hz / 10-20Hz = {E[m28].mean()/max(E[m1020].mean(),1e-12):.2f} "
          f"(>2.5 suggests voiceover)")
    # RMS per second
    secs = int(n // sr)
    rms = [20*np.log10(max(np.sqrt((x[i*sr:(i+1)*sr]**2).mean()), 1e-9)) for i in range(secs)]
    print("rms dBFS/s: " + " ".join(f"{v:.0f}" for v in rms))
    # tempo via onset autocorrelation
    flux = np.diff(np.sqrt(S.sum(axis=1)))
    flux = np.maximum(flux, 0)
    flux -= flux.mean()
    ac = np.correlate(flux, flux, mode="full")[len(flux)-1:]
    lags = np.arange(len(ac)) / efps
    valid = (lags > 0.25) & (lags < 2.0)
    li = np.argsort(-ac[valid])[:5]
    cands = sorted(set(round(60/lags[valid][i]) for i in li))
    print(f"tempo candidates (BPM): {cands}")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    def add(name, fn):
        s = sub.add_parser(name)
        s.add_argument("video")
        s.set_defaults(fn=fn)
        return s
    s = add("probe", lambda a: print(json.dumps(probe(a.video), indent=2)))
    s = add("cuts", cmd_cuts)
    s.add_argument("--abs", dest="abs_", type=float, default=16.0)
    s.add_argument("--ratio", type=float, default=8.0)
    s.add_argument("--hist", type=float, default=0.35)
    s.add_argument("--win", type=int, default=15)
    s.add_argument("--nms", type=float, default=0.25)
    s.add_argument("--top", type=int, default=40)
    s = add("cutscan", cmd_cutscan)
    s.add_argument("--abs", dest="abs_", type=float, default=12.0)
    s.add_argument("--ratio", type=float, default=5.0)
    s = add("verify", cmd_verify)
    s.add_argument("--times", required=True)
    s.add_argument("--out", required=True)
    s = add("motion", cmd_motion)
    s.add_argument("--thresh", type=float, default=1.2)
    s.add_argument("--smooth", type=float, default=0.2)
    s.add_argument("--minseg", type=float, default=0.25)
    s = add("beats", cmd_beats)
    s.add_argument("--thresh", type=float, default=1.5)
    s.add_argument("--minsep", type=float, default=0.35)
    s = add("strip", cmd_strip)
    s.add_argument("--start", type=float, required=True)
    s.add_argument("--end", type=float, required=True)
    s.add_argument("--step", type=float, default=0.5)
    s.add_argument("--cols", type=int, default=6)
    s.add_argument("--width", type=int, default=320)
    s.add_argument("--out", required=True)
    s = add("palette", cmd_palette)
    s.add_argument("--fps", type=float, default=2.0)
    s.add_argument("--n", type=int, default=14)
    s = add("px", cmd_px)
    s.add_argument("--t", type=float, required=True)
    s.add_argument("--box", action="append", required=True)
    s = add("hues", cmd_hues)
    s.add_argument("--t", type=float, required=True)
    s.add_argument("--minchroma", type=int, default=60)
    s.add_argument("--minval", type=int, default=70)
    s.add_argument("--minshare", type=float, default=0.0008)
    s = add("audio", cmd_audio)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
