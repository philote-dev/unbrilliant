#!/usr/bin/env python3
"""textkit: measure the on-screen TEXT of a reference film.

refkit measures how a film moves. This measures what it says. A film with no
voiceover has to carry its exposition in pixels, so the word budget, the dwell
per line, and whether the picture holds still while copy is up are the numbers
that decide whether a silent cut can work.

Frames are sampled, OCR'd with tesseract, and words are kept only above a cap
height threshold, because interface chrome inside a product mock is legible
without being addressed to the viewer. Lines are linked across samples by fuzzy
match so OCR jitter and text that is still animating in do not read as new copy.

Requires tesseract on PATH (brew install tesseract). No Python dependencies
beyond the standard library.

    python scripts/refkit/textkit.py read    <slug|path> [fps]
    python scripts/refkit/textkit.py lines   <slug> [tier]
    python scripts/refkit/textkit.py settled <slug|path>
    python scripts/refkit/textkit.py table   [slug ...]
    python scripts/refkit/textkit.py gate    <path>

`gate` points the same measurements at a film WE made and fails on a non-zero
exit, which is how the reference findings become a build gate rather than a
document nobody re-reads.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path

CACHE = Path(os.environ.get(
    "REFERENCE_CACHE",
    Path(__file__).resolve().parents[2] / ".reference-cache"))
OUT = CACHE / "_text"

CONF_MIN = 55
# Cap height as a fraction of frame height. Below COPY it is interface texture.
# At or above SCRIPT the film is addressing you; LARGE is headline scale, and is
# the tier that behaves like a narrator's line.
H_COPY = 0.020
H_SCRIPT = 0.035
H_LARGE = 0.055

WIDTH = 1280
JOBS = 8
MOTION_W, MOTION_H = 96, 54


def sh(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    kw.setdefault("stdin", subprocess.DEVNULL)
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def resolve(target: str) -> Path:
    p = Path(target)
    if p.exists():
        return p
    for name in ("source.mp4", "review-960.mp4"):
        c = CACHE / target / name
        if c.exists():
            return c
    raise SystemExit(f"no media for {target!r}")


def slug_of(target: str) -> str:
    """Name a reading.

    A cached reference lives at `<cache>/<slug>/source.mp4`, so its slug is
    the parent directory. Anything else, including a film we just rendered,
    is named by its own filename. Deriving the slug from the parent
    unconditionally means every render under `out/sandbox/` reads and writes
    the same file, so a gate run silently reports on the previous render.
    """
    p = Path(target)
    if p.exists() and p.parent.parent == CACHE:
        return p.parent.name
    return p.stem


def duration(path: Path) -> float:
    out = sh(["ffprobe", "-v", "error", "-show_entries", "format=duration",
              "-of", "default=nw=1:nk=1", str(path)])
    return float(out.stdout.strip())


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", s.lower()).strip()


def stats(vals: list[float]) -> dict:
    v = sorted(vals)
    if not v:
        return {"n": 0, "median": 0, "mean": 0, "p90": 0, "max": 0}
    return {"n": len(v), "median": round(v[len(v) // 2], 2),
            "mean": round(sum(v) / len(v), 2),
            "p90": round(v[int(len(v) * 0.9)], 2), "max": round(v[-1], 2)}


# ---------------------------------------------------------------- OCR


def _parse_tsv(tsv: Path, frame_h: int) -> list[dict]:
    if not tsv.exists():
        return []
    rows = tsv.read_text(errors="ignore").splitlines()
    if len(rows) < 2:
        return []
    head = rows[0].split("\t")
    idx = {k: i for i, k in enumerate(head)}
    grouped: dict[tuple, list[dict]] = defaultdict(list)
    for r in rows[1:]:
        c = r.split("\t")
        if len(c) < len(head):
            continue
        try:
            conf = float(c[idx["conf"]])
        except ValueError:
            continue
        txt = c[idx["text"]].strip()
        if conf < CONF_MIN or not txt or not re.search(r"[A-Za-z0-9]", txt):
            continue
        key = (c[idx["block_num"]], c[idx["par_num"]], c[idx["line_num"]])
        grouped[key].append({"t": txt, "h": int(c[idx["height"]]),
                             "x": int(c[idx["left"]]), "y": int(c[idx["top"]])})
    out = []
    for words in grouped.values():
        words.sort(key=lambda w: w["x"])
        out.append({
            "text": " ".join(w["t"] for w in words),
            "words": len(words),
            "h_frac": max(w["h"] for w in words) / frame_h,
            "y": min(w["y"] for w in words) / frame_h,
        })
    return out


def _link(prev: list[str], cur: str, thresh: float = 0.72) -> str | None:
    best, score = None, 0.0
    for p in prev:
        r = SequenceMatcher(None, p, cur).ratio()
        if r > score:
            best, score = p, r
    return best if score >= thresh else None


def cmd_read(target: str, fps: float = 4.0) -> None:
    video = resolve(target)
    slug = slug_of(target)
    dur = duration(video)
    tmp = Path(tempfile.mkdtemp(prefix=f"textkit-{slug}-"))
    try:
        sh(["ffmpeg", "-nostdin", "-v", "error", "-i", str(video),
            "-vf", f"fps={fps},scale={WIDTH}:-2", "-q:v", "3",
            str(tmp / "f%05d.jpg")])
        frames = sorted(tmp.glob("f*.jpg"))
        if not frames:
            raise SystemExit(f"{slug}: no frames extracted")

        dims = sh(["ffprobe", "-v", "error", "-select_streams", "v:0",
                   "-show_entries", "stream=width,height", "-of", "csv=p=0",
                   str(frames[0])]).stdout.strip().split(",")
        frame_h = int(dims[1])

        runner = tmp / "one.sh"
        runner.write_text(
            '#!/bin/sh\ntesseract "$1" "${1%.jpg}" --psm 11 -l eng tsv 2>/dev/null\n')
        runner.chmod(0o755)
        subprocess.run(["xargs", "-P", str(JOBS), "-n", "1", str(runner)],
                       input="\n".join(str(f) for f in frames),
                       capture_output=True, text=True)

        per_frame = []
        for i, f in enumerate(frames):
            recs = _parse_tsv(f.with_suffix(".tsv"), frame_h)
            keyed = {}
            for r in recs:
                n = norm(r["text"])
                if n and r["h_frac"] >= H_COPY:
                    keyed[n] = r
            per_frame.append({
                "t": round(i / fps, 2),
                "norm": list(keyed),
                "meta": {n: (round(r["h_frac"], 4), round(r["y"], 3))
                         for n, r in keyed.items()},
                "words_copy": sum(r["words"] for r in recs if r["h_frac"] >= H_COPY),
                "words_script": sum(r["words"] for r in recs if r["h_frac"] >= H_SCRIPT),
            })
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    live: dict[str, dict] = {}
    done: list[dict] = []
    for fr in per_frame:
        nxt: dict[str, dict] = {}
        for c in fr["norm"]:
            h, y = fr["meta"][c]
            k = c if c in live else _link(list(live), c)
            if k is not None and k in live:
                rec = live.pop(k)
                rec["end"] = fr["t"]
                rec["h"] = max(rec["h"], h)
                if len(c) > len(rec["text"]):
                    rec["text"] = c
            else:
                rec = {"text": c, "start": fr["t"], "end": fr["t"], "h": h, "y": y}
            rec["frames"] = rec.get("frames", 0) + 1
            nxt[c] = rec
        done.extend(live.values())
        live = nxt
    done.extend(live.values())

    step = 1.0 / fps
    for r in done:
        r["dwell"] = round(r["end"] - r["start"] + step, 2)
        r["words"] = len(r["text"].split())
        r["cps"] = round(len(r["text"]) / r["dwell"], 1) if r["dwell"] else 0
        r["tier"] = ("large" if r["h"] >= H_LARGE
                     else "script" if r["h"] >= H_SCRIPT else "chrome")

    solid = sorted((r for r in done if r["frames"] >= 2), key=lambda r: r["start"])
    big = [r for r in solid if r["tier"] == "large"]
    mins = dur / 60

    summary = {
        "slug": slug, "duration_s": round(dur, 1), "sample_fps": fps,
        "lines_large": len(big),
        "words_large": sum(r["words"] for r in big),
        "wpm_large": round(sum(r["words"] for r in big) / mins, 1) if mins else 0,
        "words_per_line": round(sum(r["words"] for r in big) / len(big), 2) if big else 0,
        "pct_time_large": round(
            100 * sum(1 for f in per_frame
                      if any(f["meta"][n][0] >= H_LARGE for n in f["norm"]))
            / len(per_frame), 1),
        "dwell": stats([r["dwell"] for r in big]),
        "cps": stats([r["cps"] for r in big]),
        "lines_all": len(solid),
        "wpm_all": round(sum(r["words"] for r in solid) / mins, 1) if mins else 0,
    }

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{slug}.json").write_text(json.dumps(
        {"summary": summary, "lines": solid, "per_frame": per_frame}, indent=1))
    print(json.dumps(summary, indent=1))


# ---------------------------------------------------------------- reporting


def _load(slug: str) -> dict:
    p = OUT / f"{slug}.json"
    if not p.exists():
        raise SystemExit(f"no reading for {slug!r}; run: textkit.py read {slug}")
    return json.loads(p.read_text())


def cmd_lines(slug: str, tier: str = "large") -> None:
    d = _load(slug)
    want = {"large": ("large",), "script": ("large", "script"),
            "all": ("large", "script", "chrome")}[tier]
    rows = [r for r in d["lines"] if r["tier"] in want]
    print(f"{d['summary']['slug']}  {d['summary']['duration_s']}s  "
          f"{len(rows)} lines at tier {tier!r}")
    for r in rows:
        print(f"{r['start']:8.1f}s dwell={r['dwell']:6.2f}s h={r['h']:.3f} "
              f"{r['cps']:5.1f}cps {r['words']:3d}w  {r['text'][:76]}")


def cmd_settled(target: str) -> None:
    """Motion of the picture while copy is settled on screen.

    A card animating in is itself motion, so only the interior of each copy run
    is sampled. A ratio well under 1.0 means the film stops the picture to buy
    reading time, which is what every silent reference does.
    """
    video = resolve(target)
    slug = slug_of(target)
    d = _load(slug)
    fps = d["summary"]["sample_fps"]

    raw = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", str(video), "-vf",
         f"fps={fps},scale={MOTION_W}:{MOTION_H},format=gray", "-f", "rawvideo", "-"],
        capture_output=True, stdin=subprocess.DEVNULL).stdout
    n = MOTION_W * MOTION_H
    fr = [raw[i * n:(i + 1) * n] for i in range(len(raw) // n)]
    mot = [0.0] + [sum(abs(x - y) for x, y in zip(a, b)) / n
                   for a, b in zip(fr, fr[1:])]

    step = 1.0 / fps
    total = min(len(d["per_frame"]), len(mot))
    inside: set[int] = set()
    runs = [r for r in d["lines"] if r["tier"] == "large" and r["dwell"] >= 2 * step]
    for r in runs:
        lo = int(round(r["start"] / step)) + 1
        hi = int(round(r["end"] / step))
        inside.update(range(max(1, lo), min(hi, total)))

    def med(v):
        return sorted(v)[len(v) // 2] if v else 0.0

    settled = [mot[i] for i in sorted(inside)]
    other = [mot[i] for i in range(1, total) if i not in inside]
    base = mot[1:total]
    print(json.dumps({
        "slug": slug, "runs": len(runs),
        "pct_runtime_settled_copy": round(100 * len(settled) / max(1, total - 1), 1),
        "motion_settled": round(med(settled), 2),
        "motion_elsewhere": round(med(other), 2),
        "ratio_settled_to_baseline": round(med(settled) / med(base), 2) if med(base) else 0,
    }, indent=1))


def cmd_table(slugs: list[str]) -> None:
    """Word budgets across films, recomputed from the line data.

    Derived rather than read from the stored summary so that readings taken by
    an older version of this tool still tabulate.
    """
    if not slugs:
        slugs = sorted(p.stem for p in OUT.glob("*.json"))
    print(f"{'film':<20}{'dur':>8}{'lines':>7}{'words':>7}{'wpm':>7}"
          f"{'dwellMd':>9}{'w/line':>8}{'cpsMd':>7}")
    rows = []
    for s in slugs:
        try:
            d = _load(s)
        except SystemExit:
            continue
        dur = d["summary"]["duration_s"]
        # a stray glyph OCR'd off a moving picture is not copy; real headline
        # lines are longer than three characters
        big = [r for r in d["lines"] if r["h"] >= H_LARGE and len(r["text"]) >= 4]
        if not big:
            rows.append((0.0, s, dur, 0, 0, 0, 0, 0))
            continue
        words = sum(r["words"] for r in big)
        wpm = words / (dur / 60) if dur else 0
        rows.append((wpm, s, dur, len(big), words,
                     stats([r["dwell"] for r in big])["median"],
                     round(words / len(big), 2),
                     stats([r["cps"] for r in big])["median"]))
    for wpm, s, dur, n, words, dwell, wl, cps in sorted(rows):
        print(f"{s:<20}{dur:>7.0f}s{n:>7}{words:>7}{wpm:>7.1f}"
              f"{dwell:>8}s{wl:>8}{cps:>7}")


# ---------------------------------------------------------------- gate

#: Budgets for a film WE make, taken from the reference measurements rather
#: than from taste. The twelve silent product films median 53 words per minute
#: at headline scale and the one long silent explainer manages 12, so above
#: roughly 50 a teaching film is over budget and above 100 it is a slide deck
#: with animation.
BUDGET_WPM = 50.0

#: Motion while copy is settled, against the film's own baseline. The silent
#: references median 0.70 and the cleanest example holds 0.00 for a 68-second
#: briefing. A film built to freeze deliberately should beat the median
#: comfortably, so the gate is set well below it: anything near 0.70 means
#: something is still animating under the copy.
FREEZE_RATIO = 0.35

#: A line held below the broadcast floor is recognised as a shape, not read.
#: Netflix requires 5/6 of a second minimum per subtitle event.
DWELL_FLOOR = 0.83

#: And the reading-speed ceiling, 20 characters per second for adult
#: programmes. Ours should sit well inside it.
CPS_CEILING = 20.0


def cmd_gate(target: str) -> int:
    """Measure one of our own renders against the reference band.

    This is the honest half of the freeze check. A scene can declare a beat
    frozen in its beat sheet and still leave an updater running, so the
    number that counts comes off the finished file.
    """
    slug = slug_of(target)
    reading = OUT / f"{slug}.json"
    # Re-read whenever the film is newer than the reading. Gating a fresh
    # render against a cached measurement of the previous one is worse than
    # having no gate, because it reports confidently and is wrong.
    if (not reading.exists()
            or reading.stat().st_mtime < resolve(target).stat().st_mtime):
        cmd_read(target)
        print()
    d = _load(slug)
    dur = d["summary"]["duration_s"]
    # A "glyph" taller than a quarter of the frame is not a glyph. It is
    # tesseract reading a chart bar or a diagram edge as a letter.
    big = [r for r in d["lines"]
           if H_LARGE <= r["h"] <= 0.25 and len(r["text"]) >= 4]
    words = sum(r["words"] for r in big)
    wpm = words / (dur / 60) if dur else 0.0
    dwell = stats([r["dwell"] for r in big])
    cps = stats([r["cps"] for r in big])

    # Duration and reading speed are properties of a *caption*, and the
    # broadcast rules they come from are written per subtitle event. A single
    # word that crosses the cap-height threshold because the camera pushed in
    # on the object it labels is not a caption; it is recognised rather than
    # read, and holding it for a second would be wrong. So the pacing checks
    # look at phrases, while the word budget above counts everything.
    phrases = [r for r in big if r["words"] >= 2]
    short = [r for r in phrases if r["dwell"] < DWELL_FLOOR]
    fast = [r for r in phrases if r["cps"] > CPS_CEILING]

    import io
    from contextlib import redirect_stdout
    buf = io.StringIO()
    with redirect_stdout(buf):
        cmd_settled(target)
    settled = json.loads(buf.getvalue())

    # Two of these can fail a build and two can only warn, and the split is
    # about what OCR can be trusted for rather than about how much each rule
    # matters. Word count and motion are robust: losing a line costs a few
    # words, and the motion measure does not depend on reading anything. But
    # a linked run's `dwell` is a LOWER bound, because OCR drops a line the
    # moment something animates across it, so `cps` is an UPPER bound. Gating
    # hard on an upper bound fails films that are fine.
    hard = [
        ("word budget", wpm <= BUDGET_WPM,
         f"{words} words over {dur:.0f}s is {wpm:.1f} wpm "
         f"(ceiling {BUDGET_WPM:.0f})"),
        ("freeze", settled["ratio_settled_to_baseline"] <= FREEZE_RATIO,
         f"motion while copy is settled is "
         f"{settled['ratio_settled_to_baseline']} of baseline "
         f"(ceiling {FREEZE_RATIO})"),
    ]
    soft = [
        ("dwell floor", not short,
         f"{len(short)} of {len(phrases)} phrases held under {DWELL_FLOOR}s"),
        ("reading speed", not fast,
         f"{len(fast)} of {len(phrases)} phrases above {CPS_CEILING} cps "
         f"(median {cps['median']})"),
    ]
    print(f"gate  {slug}  {dur:.0f}s  {len(big)} headline lines, "
          f"{len(phrases)} of them phrases  dwell median {dwell['median']}s")
    bad = 0
    for name, ok, detail in hard:
        print(f"  {'PASS' if ok else 'FAIL'}  {name:<14} {detail}")
        bad += 0 if ok else 1
    for name, ok, detail in soft:
        print(f"  {'PASS' if ok else 'WARN'}  {name:<14} {detail}")
    if fast:
        print("        (check these by hand; OCR dwell is a lower bound, so "
              "cps is an upper bound)")
        for r in fast:
            print(f"        {r['start']:7.1f}s {r['dwell']:5.2f}s "
                  f"{r['cps']:5.1f}cps  {r['text'][:60]}")
    return bad


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    cmd, rest = argv[1], argv[2:]
    if cmd == "read":
        cmd_read(rest[0], float(rest[1]) if len(rest) > 1 else 4.0)
    elif cmd == "lines":
        cmd_lines(rest[0], rest[1] if len(rest) > 1 else "large")
    elif cmd == "settled":
        cmd_settled(rest[0])
    elif cmd == "table":
        cmd_table(rest)
    elif cmd == "gate":
        return cmd_gate(rest[0])
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
