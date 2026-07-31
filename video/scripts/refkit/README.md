# refkit: reference video analysis toolkit

Tools for studying a reference film's pacing, palette, and technique before
building anything. Produced during the reference-workshop intake passes and
preserved here because `.reference-cache/` is gitignored.

Records produced with these tools live in `video/reference-workshop/`.

These tools used to live inside the cache tree at `video/.reference-cache/_tools/`.
`video/scripts/refkit/` is now the only copy; that second copy has been deleted.

## Setup

Python with numpy, PIL, and scipy is available in the sandbox virtualenv:

```bash
source video/sandbox/.venv/bin/activate
```

Media is read from `video/.reference-cache/<slug>/`. Override the location with
the `REFERENCE_CACHE` environment variable.

## Commands

```bash
python scripts/refkit/refkit.py media   <slug>              # contact sheet, review-960.mp4, stills
python scripts/refkit/refkit.py blocks  <slug> [step]       # dense per-block frame sheets
python scripts/refkit/refkit.py cuts    <slug>              # ranked cut candidates
python scripts/refkit/refkit.py pairs   <slug> t1,t2,...    # before/after verification sheet
python scripts/refkit/refkit.py beats   <slug>              # beat and motion/hold analysis
python scripts/refkit/refkit.py palette <slug>              # pixel-share palette, full resolution
python scripts/refkit/refkit.py probe   <slug> t x y w h    # modal colour of a region
python scripts/refkit/refkit.py topcols <slug> t            # top colours of one frame
python scripts/refkit/refkit.py audio   <slug>              # loudness, band energy, tempo
python scripts/refkit/refkit.py grid    <slug> t0 t1 n      # ad-hoc labelled strip
python scripts/refkit/drift_fit.py   <video> --frames n0,n1,... [--axis y] [--thresh 200] [--fps FPS]  # fit a moving marker's centroid to a line
python scripts/refkit/swap_check.py  rate <video> --frames n0,n1,... [--axis x] [--thresh 200] [--fps FPS]     # centroid-fit rate on one side of a swap
python scripts/refkit/swap_check.py  content <video> --frames n0,n1,... --box x,y,w,h [--fps FPS]              # per-frame-pair MAD in a fixed box
python scripts/refkit/hold_check.py  <video> [--abs 16.0] [--ratio 8.0] [--win 15]  # cut positions and hold lengths against a local baseline
python scripts/refkit/plate_fit.py   <video> t0 t1 --box x,y,w,h [--scale-range lo,hi] [--shift-range N] [--fps FPS]  # rigid 2D (scale + translation) fit between two frames
```

`fetch.sh` downloads a reference. `runall.sh` runs a standard pass over a slug.

The four commands above (`drift_fit.py`, `swap_check.py`, `hold_check.py`,
`plate_fit.py`) were built for the techniques lab
(`video/src/films/techniques-lab/`), not for reference intake; see that
directory's own README for what each measures and why.

## textkit gate

`textkit.py gate <path>` points the reference measurements at a film **we**
made and exits non-zero when it misses. Four checks, all thresholds taken from
the measured band rather than from taste:

| check | threshold | where it comes from |
| --- | --- | --- |
| word budget | 50 wpm at headline scale | silent product films median 53, the long silent explainer manages 12 |
| freeze | motion under copy at 0.35 of baseline | silent references median 0.70, the cleanest example holds 0.00 |
| dwell floor | no line under 0.83s | Netflix minimum subtitle duration, 5/6 of a second |
| reading speed | no line over 20 cps | Netflix adult reading-speed cap |

The freeze check is the one worth running. A scene can declare a beat frozen in
its own beat sheet and still leave an updater running underneath, so the number
that counts is the one measured off the finished file.

## textkit: what the film says

`refkit.py` measures how a film moves. `textkit.py` measures what it says, which
is the question that decides whether a film can work with no voiceover.

```bash
python scripts/refkit/textkit.py read    <slug|path> [fps]  # OCR pass -> _text/<slug>.json
python scripts/refkit/textkit.py lines   <slug> [tier]      # every line with dwell and cps
python scripts/refkit/textkit.py settled <slug>             # motion while copy is on screen
python scripts/refkit/textkit.py table   [slug ...]         # word budgets across films
```

Needs `tesseract` on PATH; no Python dependencies beyond the standard library, so
it runs outside the sandbox virtualenv.

Two things make the numbers trustworthy:

**Tier by cap height, not by presence.** A product mock is full of legible
interface text that is not addressed to the viewer. Words are bucketed by height
as a fraction of frame height: under 2% is ignored, 3.5% is the film talking,
5.5% and above is headline scale. On LangEase the untiered count is 207 words per
minute and the large tier is 54; only the second number is the script.

**Only the interior of a copy run counts as settled.** A card animating in is
itself motion, so measuring "is the picture moving while text is up" naively
reports that energetic type rides over movement. Dropping the arrival and
departure samples reverses the answer on several films.

## Why this exists: the cut-detection problem

**ffmpeg's built-in scene detection is unreliable for this work.** The usual
recipe, `select='gt(scene,0.3)'`, was unusable on every reference we analysed. It
misses real cuts on films that are white-on-white or charcoal-on-charcoal,
because a full-frame type swap scores near zero, and it reports false positives
on fast moves.

Three techniques, layered, gave results we could trust:

1. **Mean absolute difference against a local median.** Compare each frame to its
   neighbours on downscaled grayscale, then score against the local 15-frame
   neighbourhood median rather than a global threshold. This adapts to a film's
   own contrast range.
2. **The event-width test.** A hard cut is a *one-frame* discontinuity. Any
   transition (wipe, dissolve, scale-through) spans three or more frames. Width
   alone is the strongest single discriminator.
3. **Frame-triplet confirmation.** Render the exact adjacent frames around each
   candidate and look.

The difference this makes is not marginal. On Lovio the naive pass proposed 29
cuts against an actual 10; on LangEase it proposed 8 against an actual **zero**.

The toolkit is calibrated against `02-aside.md`, which it reproduces exactly (4
cuts, same timestamps, same shot lengths). Re-verify against that record after
changing detection logic.

## Detecting voiceover

Do not use speech-envelope amplitude modulation; it does not discriminate. The
**bass-to-speech band energy ratio** does, cleanly. Compare the 20 to 160 Hz band
against the 300 to 3400 Hz speech band:

- A music-only bed scores roughly 12 to 156
- A narrated film scores near 3

Across our thirteen references only Sana Learn is narrated, at 3.4 against 41 to
156 for the rest.

## Two measurement traps

**Never sample a palette from a contact sheet.** Downscaling shifts colours. In
the Aside analysis several charcoal body phrases read as blue in downscaled
tiles and were plain charcoal at full resolution.

**Distinguish hard cuts from perceived beats.** Aside has 4 hard cuts and 51
perceived beats. Reporting only one number hides the technique entirely: that
film feels fast because content swaps inside a persistent frame, not because it
cuts.
