# Techniques lab

We analysed 25 product films frame by frame and catalogued 74 text and
transition techniques with measured numbers, in
`docs/plans/2026-07-28-text-and-transitions.md`. This plan builds a
**techniques lab**: an isolated, renderable demo of each of four of the most
transferable techniques, so each can be judged on its own without a film's
confounds.

Background survey: `docs/plans/2026-07-30-prototype-foundation.md` describes
the codebase's conventions, reusable primitives, and gallery patterns in
detail. Task briefs below restate the specific facts each task needs from it;
an implementer does not need to read it separately.

The lab lives entirely inside one new directory,
`video/src/films/techniques-lab/`, with its own `entry.ts` and `Root.tsx`
(the "private lab root" pattern, already used by
`video/src/films/spatial/lab/` and `video/src/films/falcon/lab/`). This plan
follows the `spatial/lab` version of the pattern specifically, because it is
the cleaner of the two: a one-line `entry.ts` that only calls `registerRoot`,
and a `Root.tsx` that lists plain `<Composition>` elements with no wrapper
indirection. Nothing in `video/src/index.ts` or `video/src/Root.tsx` changes.

Five tasks, run strictly in sequence (never in parallel), each by a fresh
implementer subagent:

- Task 1 builds the lab harness (the empty root, wired to render).
- Task 2 builds and measures the drift dial (catalogue 5.17).
- Task 3 builds and measures the velocity-preserving swap (catalogue 5.18).
- Task 4 builds and measures the accelerando ramp into a metronome
  (catalogue 4.7).
- Task 5 builds and measures the offline-render plate (catalogue 6.9).

Every technique task's pass condition is a numeric measurement of the
rendered output, compared against a reference number from the catalogue,
produced by a command that actually exists (either an existing `refkit`
tool, or a small one-off script this plan specifies in full).

## Global Constraints

These apply to every task below and are binding. A reviewer holds an
implementer to these even where a task's own text does not repeat every
word.

**Where the work happens.** The worktree is
`/Users/philote/.config/superpowers/worktrees/unbrilliant/reference-techniques-lab`
on branch `feat/reference-techniques-lab`. Dependencies are already
installed there and `npx tsc --noEmit` (run from that worktree's `video/`
directory) passes clean on the baseline before any task starts. All file
paths in this plan are relative to the repository root of that worktree
unless stated otherwise (for example `video/src/films/techniques-lab/entry.ts`
means `<worktree>/video/src/films/techniques-lab/entry.ts`).

**No em-dashes.** The em dash character (Unicode code point U+2014), in any
spaced or unspaced form, must not appear anywhere: not in code, not in
comments, not in commit messages, not in any file this plan asks you to
create or edit. Use a period, comma, colon, semicolon, parentheses, or a
plain hyphen `-` instead.

**Renders must be deterministic.** No `Math.random()`, no `Date.now()`, no
CSS `@keyframes` or CSS `animation`/`transition` properties. Every visual
change is a pure function of `useDesignFrame()` (or `useCurrentFrame()`
where a task says so explicitly). If a task needs pseudo-randomness (none
of them do, but if an implementer is tempted), it must be seeded from the
frame number or a fixed constant, never from wall-clock time.

**Do not touch shared root files.** Do not edit `video/src/index.ts` or
`video/src/Root.tsx`. The lab registers its own compositions through
`video/src/films/techniques-lab/entry.ts` and
`video/src/films/techniques-lab/Root.tsx`, created in Task 1. Every
Remotion CLI command in this plan therefore points at
`src/films/techniques-lab/entry.ts` as its entry point, not `src/index.ts`.

**Do not run `npm audit fix`.** The project has two pre-existing
high-severity transitive vulnerabilities that are out of scope for this
work.

**Do not fix the five known-defective primitives.** The catalogue records
2.3 (scale-through exit), 2.5 (physical disposal), 3.6 (container morph),
5.6 (icon unfold to full-frame wipe), and 5.7 (over-brighten wash) as
defective, all implemented privately inside
`video/src/films/aside-cut/WillowAsideCut.tsx`. A survey pass confirmed all
five defects are still present. None of the five tasks below touches any
of these five techniques or that file; if an implementer notices one of
these defects while working, it is out of scope and must not be touched.

**No linter, no test runner, in `video/`.** There is no ESLint config and
no test runner wired into `video/package.json`. Verification for every task
is exactly three things, in order: `npx tsc --noEmit` (run from `video/`)
passes with zero errors; a still render of the new composition succeeds and
produces a non-empty PNG; and the task's own numeric measurement (detailed
in that task) passes. Do not skip the measurement step because there is no
test command to run it under; the measurement commands are given in full in
each task.

**Colors are literal, not brand tokens, in every lab composition.** The
project's brand color tokens (`COLORS.background` and similar, in
`video/src/brand/`) resolve differently for the light and dark theme, and
the light theme's background (`#F2F4F7`) is close enough to white to
interfere with the luma-threshold measurements these tasks depend on.
Every composition built in Tasks 2 through 5 uses fixed literal hex colors
written directly in that component's own file, not an import from
`video/src/brand/`. This is deliberate: it keeps the measurement scripts'
thresholds valid regardless of which theme is active anywhere else in the
project.

**None of the four techniques in this plan require any Tier C (private,
unexported) code.** A survey confirmed that catalogue entries 5.17, 5.18,
4.7, and 6.9 are not implemented anywhere in the existing codebase, private
or otherwise. Every component in Tasks 2 through 5 is written fresh; no
task needs to copy or export a const from `WillowAsideCut.tsx` or anywhere
else.

**Python measurement scripts.** All new Python scripts live in
`video/scripts/refkit/`, alongside the existing `vidkit.py`, `battery.py`,
and `verify_frames.py`. Run them with the project's existing virtualenv,
from the repository root:

```bash
source video/sandbox/.venv/bin/activate
python video/scripts/refkit/<script>.py ...
```

That virtualenv already has `numpy`, `scipy`, and `Pillow` (`PIL`)
installed; do not add a new virtualenv, a `requirements.txt`, or a package
manager install step. A new script that needs `probe`, `gray_frames`, or
`diff_signal` from `vidkit.py` should import it exactly the way
`battery.py` does:

```python
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import vidkit as vk
```

A new script that needs frame-exact decoding by integer frame index (not
by timestamp, which cannot reliably resolve a one-frame discontinuity)
should copy the `exact()` and `probe()` functions from
`video/scripts/refkit/verify_frames.py` (reproduced below) into itself
rather than importing them, since `verify_frames.py` is a standalone script
with no `if __name__ == "__main__"` guard around its top-level code other
than `main()`, and copying keeps each measurement script runnable on its
own:

```python
def probe(path):
    import json, subprocess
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
    import subprocess
    import numpy as np
    n0 = max(0, n0)
    vf = f"select='between(n\\,{n0}\\,{n1})',scale={w}:{h}:flags=area"
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-vf", vf, "-vsync", "0",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    n = len(raw) // (w * h * 3)
    return np.frombuffer(raw[:n * w * h * 3], dtype=np.uint8).reshape(n, h, w, 3), n0
```

**Rendered output goes in `video/out/techniques-lab/`.** That is `out/` as
seen from inside `video/`, which is the path the project's own npm render
scripts already use, and `video/.gitignore` contains `out/` so it is ignored.
Create the directory if it does not exist. Do **not** render to the
repository-root `out/`: that path is not gitignored and rendered files would
be committed by a careless `git add`.

Because Remotion commands run from `video/` and the Python measurement
scripts run from the repository root, the same file has two spellings and
both appear in the tasks below. From `video/` it is
`out/techniques-lab/<name>.mp4`; from the repository root it is
`video/out/techniques-lab/<name>.mp4`. This is not a typo when you see both.

**Timing convention.** Every composition uses `fps={30}` in its
`<Composition>` registration, matching `BASE_FPS` from `video/src/timing.ts`
(`export const BASE_FPS = 30`). Read the current frame with
`useDesignFrame()` from `../../timing` (two levels up from
`video/src/films/techniques-lab/*.tsx` to `video/src/`), not
`useCurrentFrame()` directly, so the numbers in this plan mean the same
thing whether or not a later task changes the render fps. Because the
render fps equals `BASE_FPS` in every composition here, `useDesignFrame()`
returns the same integer as `useCurrentFrame()` at every frame; this plan's
frame numbers are exact integers on that basis and do not need rounding at
render time.

**Imports are relative, matching the existing lab pattern.** Files in
`video/src/films/techniques-lab/*.tsx` import from `video/src/*.ts(x)` with
`../../`, for example `import { useDesignFrame } from "../../timing";`. Do
not use the `@/*` path alias; that alias is reserved for the vendored
Remocn/shadcn component set and is not used elsewhere in the `films/`
tree.

## Task 1: Lab harness

Build the empty private lab root for the techniques lab, with one trivial
composition to prove the harness renders, and verify the render pipeline
end to end before any real technique is built on top of it.

## What to build

Create three new files:

**`video/src/films/techniques-lab/entry.ts`**, copying the pattern from the
existing `video/src/films/spatial/lab/entry.ts` exactly:

```typescript
import { registerRoot } from "remotion";

import { LabRoot } from "./Root";

registerRoot(LabRoot);
```

**`video/src/films/techniques-lab/LabPing.tsx`**, a trivial composition: a
single circle, fixed size and position, on a fixed dark background, with no
motion. Its only purpose is to prove the harness can render something. It
must export a named constant `LAB_PING_TOTAL = 30` (design frames) and a
named component `LabPing`. Sketch:

```typescript
import { AbsoluteFill } from "remotion";

export const LAB_PING_TOTAL = 30;

export const LabPing: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: "#141414" }}>
    <div
      style={{
        position: "absolute",
        left: 936,
        top: 516,
        width: 48,
        height: 48,
        borderRadius: "50%",
        backgroundColor: "#F2F2F2",
      }}
    />
  </AbsoluteFill>
);
```

(936, 516 centers a 48px circle at the 1920x1080 frame center: `(1920-48)/2
= 936`, `(1080-48)/2 = 516`.)

**`video/src/films/techniques-lab/Root.tsx`**, following the structure of
`video/src/films/spatial/lab/Root.tsx`: a doc-comment explaining this is a
private root kept out of `src/Root.tsx`, and one `<Composition>`:

```typescript
import { Composition } from "remotion";

import { LAB_PING_TOTAL, LabPing } from "./LabPing";

/**
 * A private Remotion root for the techniques lab.
 *
 * Each composition here is an isolated, renderable demo of one catalogued
 * text/transition technique, built to be judged on numeric measurement
 * rather than a film's surrounding context. These stay out of
 * `src/Root.tsx` and off the project's composition count. Render them by
 * pointing the CLI at `src/films/techniques-lab/entry.ts` instead of
 * `src/index.ts`.
 */
export const LabRoot: React.FC = () => (
  <>
    <Composition
      id="LabPing"
      component={LabPing}
      durationInFrames={LAB_PING_TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
  </>
);
```

Later tasks add more `<Composition>` entries to this same `Root.tsx` file
and more `import` lines at its top; they do not create a second root file.

## Determinism and style rules for this task

No `Math.random()`, no `Date.now()`, no CSS animation or transition
properties. No em dash characters (Unicode U+2014) anywhere in any file
created or edited. Colors are literal hex strings as shown above, not
brand tokens.

## Verification

Run these from the worktree's `video/` directory:

```bash
npx tsc --noEmit
npx remotion compositions src/films/techniques-lab/entry.ts
mkdir -p out/techniques-lab
npx remotion still src/films/techniques-lab/entry.ts LabPing out/techniques-lab/lab-ping.png --frame=15
```

(If your shell's working directory convention differs, the still command's
output path is `out/techniques-lab/lab-ping.png` relative to the
repository root; create that directory first if it does not exist.)

## Pass condition

All of the following must be true:

1. `npx tsc --noEmit` exits 0 with no errors.
2. `npx remotion compositions src/films/techniques-lab/entry.ts` lists
   exactly one composition, `LabPing`, at 1920x1080, 30fps, 30 frames.
3. `npx remotion still ... LabPing ...` succeeds and produces a PNG file
   larger than 0 bytes at the given path.
4. Opening that PNG (or checking its pixel data with any available tool)
   shows a light circle roughly centered on a dark background; it does not
   need to be pixel-perfect, this is a smoke test that the harness renders
   at all, not a measured technique.

## Task 2: The drift dial

Build a render of catalogue technique **5.17, the drift dial**: a
composition that translates at a constant, low, un-eased velocity for its
entire length. Then measure the rendered video and confirm the fitted rate
and fit quality both land in the reference's numeric band.

## The catalogue numbers (5.17)

From `docs/plans/2026-07-28-text-and-transitions.md`: the whole composition
translates at a constant low velocity for the entire length of a shot, in
one direction, with **no easing at either end**. Measured examples across
five Linear films: Linear Agent shot 5, vertical, -9.98 px/s, R2 = 0.964
over 7.0s, 1.04% of frame height per second; Linear Agent shot 6,
horizontal, -28.0 px/s, R2 = 0.990 over 2.5s, 1.46% of frame width per
second; a five-shot cohort with R2 >= 0.999 and rates from 0.74% to 11.6%
of frame dimension per second. **The usable band is roughly 1% to 4% of
frame dimension per second.** Below 1% it reads as still; above 4% it
reads as clearly moving. The lowest R2 recorded in the reference band is
0.964, so this task's floor is R2 >= 0.96. Implementation sketch from the
catalogue: `translate` driven by `useCurrentFrame()` with a constant
coefficient, no easing.

## What to build

Create **`video/src/films/techniques-lab/DriftDial.tsx`**. It must export a
named constant `DRIFT_DIAL_TOTAL = 150` (design frames, 5.0s at 30fps) and
a named component `DriftDial`.

The composition is 1920x1080. It contains:

- A fixed, literal, dark background fill, `#141414`, covering the whole
  frame, on a layer that does **not** move.
- One circular marker, diameter 48px, fill color pure white `#FFFFFF`,
  which **does** move: it translates vertically at a constant rate of
  **27 px/s upward** (that is, `translateY` decreases over time), with no
  easing, for the whole 150-frame duration. 27 px/s against a frame height
  of 1080px is exactly 2.5% of frame height per second, inside the 1% to
  4% reference band.
- Nothing else. No text, no other shapes. The marker is the only object
  brighter than the background, which is what the measurement script
  below depends on.

Position the marker so it is on-screen for the full 150 frames. At frame 0
its center is at local coordinates (960, 900); over 150 frames
(`t = frame / 30`, so `t` runs from 0 to 4.9667s) it moves to
`y = 900 - 27 * t`, ending at `y = 900 - 27 * 4.9667 = 765.9`. Its CSS
`left`/`top` should be set so the marker's un-translated center sits at
(960, 900), i.e. `left: 936px, top: 876px` (960 - 24 and 900 - 24, since
the marker is 48px and CSS `left`/`top` address its corner), with a
`transform: translateY(...)` applied on top of that fixed position. Sketch:

```typescript
import { AbsoluteFill } from "remotion";

import { useDesignFrame } from "../../timing";

export const DRIFT_DIAL_TOTAL = 150;

const RATE_PX_PER_SEC = 27;

export const DriftDial: React.FC = () => {
  const frame = useDesignFrame();
  const t = frame / 30;
  const dy = -RATE_PX_PER_SEC * t;
  return (
    <AbsoluteFill style={{ backgroundColor: "#141414" }}>
      <div
        style={{
          position: "absolute",
          left: 936,
          top: 876,
          width: 48,
          height: 48,
          borderRadius: "50%",
          backgroundColor: "#FFFFFF",
          transform: `translateY(${dy}px)`,
        }}
      />
    </AbsoluteFill>
  );
};
```

Add this composition to `video/src/films/techniques-lab/Root.tsx` (created
in Task 1): add an `import { DRIFT_DIAL_TOTAL, DriftDial } from
"./DriftDial";` line, and a second `<Composition>` block inside the same
`<>...</>` fragment, `id="DriftDial"`, `component={DriftDial}`,
`durationInFrames={DRIFT_DIAL_TOTAL}`, `fps={30}`, `width={1920}`,
`height={1080}`. Do not remove or change the existing `LabPing`
composition.

## The measurement script

No existing `refkit` tool fits a single marker's centroid across frames.
Create **`video/scripts/refkit/drift_fit.py`**:

```
python video/scripts/refkit/drift_fit.py <video> --frames <n0,n1,...> [--axis y] [--thresh 200] [--fps 30]
```

Algorithm:

1. Parse `--frames` as a comma-separated list of integer frame indices
   (this task calls it with `0,30,60,90,120,149`).
2. For each frame index `n`, decode that exact frame at full resolution
   using the `exact()` and `probe()` helpers copied from
   `verify_frames.py` (given in full in Global Constraints above):
   `frames, _ = exact(video, n, n, w, h)` where `w, h` come from `probe()`.
3. Convert the decoded RGB frame to grayscale luma with
   `luma = frame.astype(np.float32).mean(axis=2)` (a plain channel mean is
   sufficient given the huge contrast between the white marker and the
   `#141414` background).
4. Threshold: `mask = luma >= thresh` (default `thresh = 200`; the
   background luma is about 20, the marker's is 255, so any threshold
   between roughly 60 and 250 works, 200 gives a wide margin).
5. If `--axis y` (the default and what this task uses), compute the
   centroid row: `cy = np.argwhere(mask)[:, 0].mean()`. If `--axis x`,
   compute the centroid column the same way from column 1 of
   `np.argwhere`.
6. For each requested frame, record `(t, centroid)` where `t = n / fps`.
7. Fit a line with `numpy.polyfit(t_array, centroid_array, 1)` to get
   `slope, intercept`. Compute `R2 = 1 - ss_res / ss_tot` where `ss_res`
   is the sum of squared residuals from the fit and `ss_tot` is the total
   sum of squares against the mean of `centroid_array`.
8. Print each `(n, t, centroid)` triple, then print `slope` (px/s),
   `R2`, and `rate_pct = 100 * abs(slope) / dimension` where `dimension`
   is `h` for `axis=y` or `w` for `axis=x`.

If `mask` is empty for any frame (no pixel at or above `thresh`), the
script must exit with a non-zero status and a clear error message rather
than crash on an empty array or silently print `nan`.

## Verification

```bash
cd video
npx tsc --noEmit
npx remotion still src/films/techniques-lab/entry.ts DriftDial out/techniques-lab/drift-dial-still.png --frame=75
npx remotion render src/films/techniques-lab/entry.ts DriftDial out/techniques-lab/drift-dial.mp4
cd ..
source video/sandbox/.venv/bin/activate
python video/scripts/refkit/drift_fit.py video/out/techniques-lab/drift-dial.mp4 --frames 0,30,60,90,120,149 --axis y
```

## Pass condition

All of the following must be true:

1. `npx tsc --noEmit` exits 0 with no errors.
2. The still render and the mp4 render both succeed and produce non-empty
   files.
3. `drift_fit.py`'s printed `rate_pct` is between **1.0 and 4.0** (the
   reference's usable band).
4. `drift_fit.py`'s printed `R2` is **>= 0.96** (the reference's stated
   floor, from Linear Agent shot 5's 0.964).
5. The sign of the fitted slope is negative (the marker moves toward
   decreasing `y`, i.e. upward), matching this task's chosen direction.

Because this task's own target rate (27 px/s = 2.5% of height/s) is
authored directly into the component, a passing measurement mainly proves
the render pipeline, the transform, and the measurement script all agree,
not that some external unknown value has been discovered. That is
sufficient for this lab: the point of the prototype is to demonstrate the
technique lands inside the reference's band with a clean linear fit, the
way the reference method would score it.

## Task 3: The velocity-preserving swap

Build a render of catalogue technique **5.18, the velocity-preserving
swap**: a composition where a card's content changes completely on a
single frame while a camera-like translation continues at an unchanged
rate straight through that frame. Then measure both halves of the render
and confirm the translation rate is unchanged across the swap, and that
the content change occupies exactly one frame.

## The catalogue numbers (5.18)

From `docs/plans/2026-07-28-text-and-transitions.md`: "the content of a
card re-lays-out completely in one frame while the camera continues moving
at an unchanged rate straight through the change." Measured reference
(Linear Diffs 0:36.53): **the camera runs at +8.00 px/s with R2 = 1.000 on
both sides of the swap.** The preserved velocity is what lets the event be
told apart from a cut. Implementation sketch from the catalogue: keep the
transform on a parent that is never remounted, and swap the children on a
single frame.

## What to build

Create **`video/src/films/techniques-lab/VelocitySwap.tsx`**. It must
export a named constant `VELOCITY_SWAP_TOTAL = 150` (design frames, 5.0s
at 30fps) and a named component `VelocitySwap`.

The composition is 1920x1080, and the swap happens at design frame 75 (the
exact midpoint). It contains:

- A fixed, literal, dark background fill, `#141414`, covering the whole
  frame, on a layer that does not move.
- One circular marker, diameter 48px, fill color pure white `#FFFFFF`,
  translating horizontally at a constant rate of **8.00 px/s**, with no
  easing, for the entire 150-frame duration, unaffected by the swap. This
  marker is the thing the rate measurement locks onto; it represents "the
  camera" continuing at an unchanged rate. Give it a base position with
  local center at (200, 200) at frame 0 (CSS `left: 176px, top: 176px`,
  i.e. 200 minus the 24px radius), moving in the negative x direction so
  `x(t) = 200 - 8.00 * t` where `t = frame / 30`.
- One fixed rectangular card, **not translated** (a still content region,
  representing the swapped element): position `left: 760px, top: 490px,
  width: 400px, height: 100px`. Before frame 75 (inclusive of frame 74,
  exclusive of frame 75) it is filled `rgb(20, 20, 20)`. From frame 75
  onward it is filled `rgb(210, 210, 210)`. This is the single-frame
  content swap; a flat fill-color flip is used deliberately, so the swap's
  timing is unambiguous under measurement. No border, no text, no other
  content in the card.

Sketch:

```typescript
import { AbsoluteFill } from "remotion";

import { useDesignFrame } from "../../timing";

export const VELOCITY_SWAP_TOTAL = 150;

const RATE_PX_PER_SEC = 8.0;
const SWAP_FRAME = 75;

export const VelocitySwap: React.FC = () => {
  const frame = useDesignFrame();
  const t = frame / 30;
  const dx = -RATE_PX_PER_SEC * t;
  const swapped = frame >= SWAP_FRAME;
  return (
    <AbsoluteFill style={{ backgroundColor: "#141414" }}>
      <div
        style={{
          position: "absolute",
          left: 176,
          top: 176,
          width: 48,
          height: 48,
          borderRadius: "50%",
          backgroundColor: "#FFFFFF",
          transform: `translateX(${dx}px)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 760,
          top: 490,
          width: 400,
          height: 100,
          backgroundColor: swapped ? "rgb(210, 210, 210)" : "rgb(20, 20, 20)",
        }}
      />
    </AbsoluteFill>
  );
};
```

Add this composition to `video/src/films/techniques-lab/Root.tsx`: add an
`import { VELOCITY_SWAP_TOTAL, VelocitySwap } from "./VelocitySwap";` line,
and a third `<Composition>` block, `id="VelocitySwap"`,
`component={VelocitySwap}`, `durationInFrames={VELOCITY_SWAP_TOTAL}`,
`fps={30}`, `width={1920}`, `height={1080}`. Do not remove or change the
`LabPing` or `DriftDial` compositions already in that file.

## The measurement script

No existing `refkit` tool fits a marker centroid, and none checks a fixed
region's content across a single-frame boundary in one pass. Create
**`video/scripts/refkit/swap_check.py`** with two subcommands:

```
python video/scripts/refkit/swap_check.py rate <video> --frames <n0,n1,...> [--axis x] [--thresh 200] [--fps 30]
python video/scripts/refkit/swap_check.py content <video> --frames <n0,n1,...> --box x,y,w,h [--fps 30]
```

Both subcommands share the `probe()` and `exact()` helpers copied from
`verify_frames.py` (given in full in Global Constraints above).

**`rate`** implements exactly the same centroid-fit algorithm specified in
Task 2 for `drift_fit.py` (decode each requested frame exactly, grayscale
by channel mean, threshold at `--thresh`, take the centroid along
`--axis`, fit `t` vs. centroid with `numpy.polyfit`, compute R2, print
`slope` and `R2`; also print `rate_pct` if useful but it is not part of
this task's pass condition). This task calls it once for pre-swap frames
and once for post-swap frames, each a separate invocation.

**`content`** decodes every consecutive pair of frames in the `--frames`
list (the list must be consecutive integers, e.g. `72,73,74,75,76,77,78`),
crops both frames of each pair to the box `x,y,w,h` (in full-resolution
pixel coordinates), converts each crop to grayscale by channel mean, and
computes `MAD = np.abs(cropA.astype(float) - cropB.astype(float)).mean()`
for each consecutive pair. Print one line per pair: the two frame indices
and the MAD value.

## Verification

```bash
cd video
npx tsc --noEmit
npx remotion still src/films/techniques-lab/entry.ts VelocitySwap out/techniques-lab/velocity-swap-still.png --frame=75
npx remotion render src/films/techniques-lab/entry.ts VelocitySwap out/techniques-lab/velocity-swap.mp4
cd ..
source video/sandbox/.venv/bin/activate
python video/scripts/refkit/swap_check.py rate video/out/techniques-lab/velocity-swap.mp4 --frames 0,15,30,45,60 --axis x --thresh 230
python video/scripts/refkit/swap_check.py rate video/out/techniques-lab/velocity-swap.mp4 --frames 90,105,120,135,149 --axis x --thresh 230
python video/scripts/refkit/swap_check.py content video/out/techniques-lab/velocity-swap.mp4 --frames 72,73,74,75,76,77,78 --box 760,490,400,100
```

**Why both `rate` calls carry `--thresh 230`, which the first draft of this
plan omitted.** The `rate` subcommand takes a whole-frame centroid of every
pixel above its luma threshold. That is fine before the swap, when the card
is dark, and it silently measures the wrong object afterwards: the swapped
card fills at `rgb(210, 210, 210)`, which clears the default threshold of
200, and all 40000 of its pixels clear that gate against the marker's 1740.
The card therefore outweighs the marker about 23 to 1 and the centroid locks onto
a stationary object, reporting a slope near zero.

A threshold of 230 isolates the marker, which is pure white at 255, from the
card at 210, and it is applied to **both** sides so the two measurements stay
symmetric and directly comparable. This is a correction to the instrument,
not a tuning of the result: the underlying motion is identical either way,
and measuring it correctly is the entire point of the task.

The trap generalises, so do not treat it as a quirk of this composition. Any
whole-frame centroid is a measurement of whatever is brightest and largest,
not of whatever you meant to track. When a composition deliberately
introduces a large bright element partway through, the centroid must be
restricted, by threshold or by box, before it means anything.

## Pass condition

All of the following must be true:

1. `npx tsc --noEmit` exits 0 with no errors.
2. The still render and the mp4 render both succeed and produce non-empty
   files.
3. The pre-swap `rate` call (frames 0,15,30,45,60, `--thresh 230`) reports a
   fitted slope between **-8.10 and -7.90 px/s** and **R2 >= 0.999**,
   matching the reference's "+8.00 px/s, R2 = 1.000" (sign is negative here
   because this task's marker moves in the negative x direction; the
   reference's sign convention is the film's own and is not being
   reproduced, only its magnitude and R2).
4. The post-swap `rate` call (frames 90,105,120,135,149, `--thresh 230`)
   reports a fitted slope in the same range, **-8.10 to -7.90 px/s**, and
   **R2 >= 0.999**, confirming the rate is unchanged across the swap.
4b. The two fitted slopes agree with each other to within **0.10 px/s**.
   This is the condition that actually expresses the technique. Conditions 3
   and 4 only check that each side is individually near the target; what
   makes this a velocity-*preserving* swap is that the two sides match, so
   the comparison is stated explicitly rather than left implied.
5. The `content` call reports exactly one consecutive pair with
   MAD > 50 (the pair spanning frames 74 and 75), and all other five
   consecutive pairs in that run report MAD < 3.0, confirming the content
   change occupies exactly one frame and nothing else in that box moves.

## Task 4: The accelerando ramp into a metronome

Build a render of catalogue technique **4.7, the accelerando ramp into a
metronome**: a sequence of flat-color "plates" cut against each other,
holds shrinking on a specific, non-uniform schedule down to a floor, then
holding that floor exactly. Then measure the rendered cut positions and
confirm they reproduce the specified schedule exactly, with zero drift in
the terminal run.

## The catalogue numbers (4.7)

From `docs/plans/2026-07-28-text-and-transitions.md`: 29 plates across
8.926s (source measurement at 23.976fps); hold lengths in **source frames**
are `20 15 14 13 12 12 11 11 10 9 8 7 6 5 4 4 | 5 5 5 5 5 | 4 4 4 4 4 4 4`.
That list has 28 values (16, then 5, then 7), one short of the "29 plates"
stated in prose; the sum of the 28 listed values (214 source frames) at
23.976fps is 8.925s, matching the stated 8.926s duration almost exactly,
so this task treats the **28-value list as ground truth** and notes the
"29 plates" figure as an unresolved off-by-one in the catalogue's prose
(possibly counting a boundary or a freeze frame not itself a plate). The
catalogue converts to **design frames at 30fps by multiplying by 1.2513**:
`25, 19, 17.5, 16.3, 15, 15, 13.8, 13.8, 12.5, 11.3, 10, 8.8, 7.5, 6.3, 5,
5`, then **five holds of 6.3**, then **seven holds of 4** multiplied by
1.2513 giving **seven holds of 5**. The ramp descends monotonically with
exactly one violation; coefficient of variation across the whole burst is
56.8%; the tail is exact, five consecutive 5-frame (source) holds then
seven consecutive 4-frame (source) holds, "zero drift in either run."

This task pre-computes the design-frame values through rounding (round
half up, matching JavaScript's `Math.round`) into the exact integer
render-frame durations every plate must use, since this composition
renders at 30fps design and render fps are identical here (`BASE_FPS =
30`). The **28 durations, in order, in render frames, are**:

```
25 19 18 16 15 15 14 14 13 11 10 9 8 6 5 5 6 6 6 6 6 5 5 5 5 5 5 5
```

Their sum is 268, so the whole composition is exactly 268 frames (8.933s
at 30fps).

## What to build

Create **`video/src/films/techniques-lab/AccelerandoRamp.tsx`**. It must
export a named constant `ACCELERANDO_RAMP_TOTAL = 268` (render frames, and
also design frames since render fps equals `BASE_FPS`) and a named
component `AccelerandoRamp`.

The composition is 1920x1080. Use Remotion's `<Series>` and
`<Series.Sequence>` (imported from `remotion`) with exactly 28 children, in
order, with `durationInFrames` set to the 28 values listed above, in that
exact order. Each `Series.Sequence` renders one full-frame flat color
fill, alternating between two literal colors by plate index so that no two
consecutive plates share a color: even indices (0, 2, 4, ...) get
`#141414`, odd indices (1, 3, 5, ...) get `#F2F2F2`. This alternation
guarantees every cut produces a large, unambiguous frame-difference
regardless of the hold length. No text, no other content; a flat
full-frame fill is deliberate, the technique under test is the timing
schedule, not the visual content of each plate.

Sketch:

```typescript
import { AbsoluteFill, Series } from "remotion";

export const ACCELERANDO_RAMP_TOTAL = 268;

const HOLDS = [
  25, 19, 18, 16, 15, 15, 14, 14, 13, 11, 10, 9, 8, 6, 5, 5, 6, 6, 6, 6, 6, 5,
  5, 5, 5, 5, 5, 5,
];

export const AccelerandoRamp: React.FC = () => (
  <Series>
    {HOLDS.map((len, i) => (
      <Series.Sequence key={i} durationInFrames={len}>
        <AbsoluteFill
          style={{ backgroundColor: i % 2 === 0 ? "#141414" : "#F2F2F2" }}
        />
      </Series.Sequence>
    ))}
  </Series>
);
```

Add this composition to `video/src/films/techniques-lab/Root.tsx`: add an
`import { ACCELERANDO_RAMP_TOTAL, AccelerandoRamp } from
"./AccelerandoRamp";` line, and a fourth `<Composition>` block,
`id="AccelerandoRamp"`, `component={AccelerandoRamp}`,
`durationInFrames={ACCELERANDO_RAMP_TOTAL}`, `fps={30}`, `width={1920}`,
`height={1080}`. Do not remove or change the three compositions already in
that file.

## The measurement script

`vidkit.py`'s `cutscan` and `cuts` commands exist for exactly this kind of
cut detection, but their default non-maximum-suppression window (0.25s,
about 7.5 frames at 30fps) is wider than several of this composition's
holds (as short as 5-6 frames), so they would merge or drop adjacent cuts.
Rather than pass unusual flag combinations to a general-purpose tool and
hope they hold up, create a small dedicated driver,
**`video/scripts/refkit/hold_check.py`**:

```
python video/scripts/refkit/hold_check.py <video> [--thresh 50.0]
```

It imports `vidkit.py` the way `battery.py` does (shown in full in Global
Constraints above: `sys.path.insert` then `import vidkit as vk`). Algorithm:

1. `g = vk.gray_frames(video)` (downscaled grayscale frames; this is fine
   here because the alternating fills cover the whole frame, so
   downscaling does not blur away the signal).
2. `d, _ = vk.diff_signal(g)` (consecutive-frame mean absolute difference;
   `d[i]` is the difference between frame `i` and frame `i+1`).
3. `cut_frames = [i + 1 for i, val in enumerate(d) if val > thresh]` (a
   spike at index `i` means the new plate starts at frame `i + 1`; this
   indexing convention matches the one already used in `vidkit.py`'s own
   `cmd_cuts`, where `idx = np.arange(1, len(d) + 1)`).
4. `total_frames = len(d) + 1` (the number of frames in the video).
5. `boundaries = [0] + cut_frames + [total_frames]`.
6. `hold_lengths = [boundaries[i + 1] - boundaries[i] for i in
   range(len(boundaries) - 1)]`.
7. Print `cut_frames` as a comma-separated list, and `hold_lengths` as a
   comma-separated list.

Default `--thresh 50.0` is deliberate: the two fill colors are `#141414`
(luma about 20) and `#F2F2F2` (luma about 242), so every genuine cut in
this composition produces a MAD near 220, and there is no motion inside a
plate to produce a false positive at any threshold above single digits.

## Verification

```bash
cd video
npx tsc --noEmit
npx remotion still src/films/techniques-lab/entry.ts AccelerandoRamp out/techniques-lab/accelerando-ramp-still.png --frame=200
npx remotion render src/films/techniques-lab/entry.ts AccelerandoRamp out/techniques-lab/accelerando-ramp.mp4
cd ..
source video/sandbox/.venv/bin/activate
python video/scripts/refkit/hold_check.py video/out/techniques-lab/accelerando-ramp.mp4
```

## Pass condition

All of the following must be true:

1. `npx tsc --noEmit` exits 0 with no errors.
2. The still render and the mp4 render both succeed and produce non-empty
   files.
3. `hold_check.py`'s printed `cut_frames` is **exactly**:
   `25, 44, 62, 78, 93, 108, 122, 136, 149, 160, 170, 179, 187, 193, 198,
   203, 209, 215, 221, 227, 233, 238, 243, 248, 253, 258, 263` (27 values,
   in that order, no extras, none missing).
4. `hold_check.py`'s printed `hold_lengths` is **exactly**:
   `25, 19, 18, 16, 15, 15, 14, 14, 13, 11, 10, 9, 8, 6, 5, 5, 6, 6, 6, 6, 6,
   5, 5, 5, 5, 5, 5, 5` (28 values, in that order), reproducing the
   schedule specified above with zero drift, including the terminal run
   of seven consecutive 5-frame holds.

## Task 5: The offline-render plate

Build a render of catalogue technique **6.9, the offline render, shipped
as a still**: a still image (a "plate") moved by a rigid 2D transform
(scale plus translation), which is what makes a flat PNG read as a lit,
moving, photographic surface rather than a drawn one. Then measure the
rendered video and confirm a rigid 2D fit collapses the raw pixel
difference the way the reference's fit does.

**Plate sourcing is out of scope for this task.** The catalogue's
reference plate is a specific dark chrome PNG from a real film
(`Raycast-Wallpaper@2x.png`) that this project does not have and is not
trying to reproduce. This task generates its own procedurally-generated,
checked-in placeholder PNG instead. The technique under test is the
mechanic (a still moved by a rigid 2D transform), not the plate's
provenance, lighting design, or visual quality.

## The catalogue numbers (6.9)

From `docs/plans/2026-07-28-text-and-transitions.md`: "the most
photographic surface in the workshop, a dark chrome field with soft
speculars, is a PNG moved with a 2D transform." Three measurements
establish it in the reference: it freezes bit-exactly frame to frame
(pair MAD 0.001 to 0.004, not tested by this task, since this task's
plate is always moving); its motion is a rigid 2D transform, and
"fitting scale plus translation on chrome-only regions drops raw MAD from
**8.9 to 28.9 down to 1.0 to 1.5 grey levels**," in the strongest case
"from 60.051 to 5.110 ... a 92% reduction." This task's pass condition
targets the stated general range: raw MAD at or above roughly the low end
of that band, and a fitted residual MAD at or below the stated 1.0 to 1.5
grey-level target.

## What to build

**Step 1: generate the placeholder plate asset.** Create
**`video/scripts/refkit/make_plate_stand_in.py`**, a one-off script with
no CLI arguments (or optional arguments with the defaults below), that
uses `PIL` (already installed in `video/sandbox/.venv`) to write a
2880x1620 PNG to `video/public/techniques-lab/plate-stand-in.png`
(create the `video/public/techniques-lab/` directory if it does not
exist). Requirements for the image, all deterministic (seeded from a
fixed constant, never from wall-clock time or unseeded randomness):

- Base fill: solid dark `rgb(6, 6, 9)` across the whole 2880x1620 canvas.
- A soft radial "specular" highlight: a radial gradient centered at
  `(2100, 500)`, radius exactly 700px, **linear** falloff (luma at
  distance `r` from center is `210` at `r=0`, `6` at `r>=700`,
  interpolated linearly in between), same gray value on all three
  channels so the gradient itself is neutral. A linear falloff is
  specified (not an eased or squared one) so the local gradient slope is
  the same, about 0.29 luma per pixel, at every point inside the radius,
  which makes the measurement box's expected response to a translation
  predictable.
- Deterministic fine grain: per-pixel noise with amplitude **±4** luma
  levels (uniform in `[-4, 4]`, added identically to all three channels
  of a pixel so the noise is gray, not colored), generated with
  `numpy.random.default_rng(42)` (a fixed seed) so the same PNG bytes are
  produced on every run. The grain exists so the rigid-fit measurement in
  Step 3 has real per-pixel structure to align, rather than a perfectly
  smooth gradient that could pass a naive fit check by accident. The
  amplitude is kept modest (±4, not larger) because the grain is baked
  into the still image and therefore gets resampled along with everything
  else when the composition scales the plate; too large an amplitude
  would let ordinary image resampling blur, not the fit's accuracy,
  dominate the residual measured in Step 3.

Run this script once by hand as part of doing this task (it is not part of
the render pipeline; it produces a static asset), and check the resulting
PNG into git at `video/public/techniques-lab/plate-stand-in.png`. This
path does not fall under the existing `video/public/plates/` gitignore
pattern (check `video/.gitignore` before committing to confirm), which
matters because this asset must be tracked, not generated at render time.

**Step 2: build the composition.** Create
**`video/src/films/techniques-lab/OfflineRenderPlate.tsx`**. It must
export a named constant `OFFLINE_RENDER_PLATE_TOTAL = 150` (design frames,
5.0s at 30fps) and a named component `OfflineRenderPlate`.

The composition is 1920x1080. It contains:

- A fixed, literal, near-black background fill, `#060609`, covering the
  whole frame (matches the plate's own base fill so any edge is not
  jarring; this is cosmetic and not part of the measurement).
- One `<Img>` (from `remotion`) displaying
  `staticFile("techniques-lab/plate-stand-in.png")` at its natural
  2880x1620 size, base-positioned so it is centered over the 1920x1080
  frame at frame 0: `left: -480px, top: -270px` (`(1920 - 2880) / 2 =
  -480`, `(1080 - 1620) / 2 = -270`), `width: 2880px, height: 1620px`.
  On top of that base position, apply a CSS `transform` that changes over
  time: `scale(s(t)) translate(dx(t)px, dy(t)px)` where `t = frame / 30`
  seconds, `s(t) = 1.0 + 0.03 * t`, `dx(t) = -20 * t`, `dy(t) = -8 * t`.
  No easing; this is a constant-rate rigid transform for the whole
  duration, matching "moved with a 2D transform." At `t=2.0s` (frame 60,
  the second frame this task measures), `s = 1.06`, `dx = -40`,
  `dy = -16`.

Sketch:

```typescript
import { AbsoluteFill, Img, staticFile } from "remotion";

import { useDesignFrame } from "../../timing";

export const OFFLINE_RENDER_PLATE_TOTAL = 150;

export const OfflineRenderPlate: React.FC = () => {
  const frame = useDesignFrame();
  const t = frame / 30;
  const scale = 1.0 + 0.03 * t;
  const dx = -20 * t;
  const dy = -8 * t;
  return (
    <AbsoluteFill style={{ backgroundColor: "#060609" }}>
      <Img
        src={staticFile("techniques-lab/plate-stand-in.png")}
        style={{
          position: "absolute",
          left: -480,
          top: -270,
          width: 2880,
          height: 1620,
          transform: `scale(${scale}) translate(${dx}px, ${dy}px)`,
        }}
      />
    </AbsoluteFill>
  );
};
```

Add this composition to `video/src/films/techniques-lab/Root.tsx`: add an
`import { OFFLINE_RENDER_PLATE_TOTAL, OfflineRenderPlate } from
"./OfflineRenderPlate";` line, and a fifth `<Composition>` block,
`id="OfflineRenderPlate"`, `component={OfflineRenderPlate}`,
`durationInFrames={OFFLINE_RENDER_PLATE_TOTAL}`, `fps={30}`,
`width={1920}`, `height={1080}`. Do not remove or change the four
compositions already in that file.

## The measurement script

No existing `refkit` tool fits a rigid 2D (scale plus translation) map
between two frames. Create **`video/scripts/refkit/plate_fit.py`**:

```
python video/scripts/refkit/plate_fit.py <video> <t0> <t1> --box x,y,w,h [--scale-range lo,hi] [--shift-range N] [--fps 30]
```

It uses the `probe()` and `exact()` helpers copied from `verify_frames.py`
(given in full in Global Constraints above), plus `scipy.ndimage`
(already installed in the project's venv). Algorithm:

1. `frame0_idx = round(float(t0) * fps)`, `frame1_idx = round(float(t1) *
   fps)` (this task calls it with `t0=0.0, t1=2.0, fps=30`, giving frame
   indices 0 and 60).
2. Decode both frames at full resolution with `exact()`.
3. Convert both to grayscale by channel mean.
4. Crop the box `x, y, w, h` from both frames' grayscale arrays:
   `cropA = grayA[y:y+h, x:x+w]`, `cropB_same = grayB[y:y+h, x:x+w]`
   (frame 1's data at the **same** coordinates, no transform applied).
5. `raw_mad = np.abs(cropA.astype(float) - cropB_same.astype(float)).mean()`
   and print it.
6. Grid search over rigid 2D transforms of frame 1's full grayscale image:
   for `scale` in `np.arange(lo, hi, 0.005)` (default `lo=1.00, hi=1.15`)
   and `dx, dy` each in `range(-N, N + 1, 2)` (default `N=60`), build the
   affine map that samples frame 1 as if it had been scaled by `scale` and
   translated by `(dx, dy)` around the frame center, using
   `scipy.ndimage.affine_transform` (or an equivalent explicit
   coordinate remap) on the full grayscale frame 1, then crop the same
   box `x, y, w, h` from the result and compute its MAD against `cropA`.
   Track the `(scale, dx, dy)` combination with the lowest MAD.
7. Print the best-fit `(scale, dx, dy)` and its MAD as `fitted_mad`.

Keep the search a single coarse grid pass; do not add a refinement pass.
The coarse grid (0.005 scale step, 2px shift step, ranges as given) is
fine enough to meet this task's pass condition given the transform
authored into the composition (see the pass condition's derivation
below), and a second pass would add complexity this task does not need.

**The measurement box.** Call this script with `--box 1300,50,500,400`.
This box is chosen so it sits entirely inside the specular highlight's
700px falloff radius (plate-local center `(2100, 500)`; this frame-pixel
box corresponds to plate-local coordinates `(1780-2280, 320-720)` at
frame 0, all within 700px of `(2100, 500)`), so every pixel in the box
carries the gradient's roughly 0.29-luma-per-pixel slope rather than
mixing in the flat background outside the highlight. It stays inside both
the 1920x1080 frame and inside the visible plate region for the whole
0 to 2s window this task measures.

## Verification

Run these from the repository root (the worktree's top-level directory,
the parent of `video/`):

```bash
source video/sandbox/.venv/bin/activate
python video/scripts/refkit/make_plate_stand_in.py
cd video
npx tsc --noEmit
npx remotion still src/films/techniques-lab/entry.ts OfflineRenderPlate out/techniques-lab/offline-render-plate-still.png --frame=60
npx remotion render src/films/techniques-lab/entry.ts OfflineRenderPlate out/techniques-lab/offline-render-plate.mp4
npx remotion render src/films/techniques-lab/entry.ts OfflineRenderPlateParallax out/techniques-lab/offline-render-plate-parallax.mp4
cd ..
python video/scripts/refkit/plate_fit.py video/out/techniques-lab/offline-render-plate.mp4 0.0 2.0 --box 1300,50,500,400
python video/scripts/refkit/plate_fit.py video/out/techniques-lab/offline-render-plate-parallax.mp4 0.0 2.0 --box 1300,50,500,400
```

The second `plate_fit.py` invocation is the negative control and is expected
to **fail** to collapse the residual. Record both printed results in your
report; the pair is the evidence, not either number alone.

(The venv only needs activating once at the top; `make_plate_stand_in.py`
and `plate_fit.py` both run under it. The important part is that
`make_plate_stand_in.py` is run once, before the first render, and its
output is saved to `video/public/techniques-lab/plate-stand-in.png` and
checked into git alongside the code.)

## Pass condition

All of the following must be true:

1. `npx tsc --noEmit` exits 0 with no errors.
2. `video/public/techniques-lab/plate-stand-in.png` exists, is exactly
   2880x1620, and is checked into git (not gitignored).
3. The still render and the mp4 render both succeed and produce non-empty
   files.
4. `plate_fit.py`'s printed `raw_mad` (comparing frame 0 and frame 60 in
   the box `1300,50,500,400` with no transform applied) is **>= 8.0** grey
   levels, inside the reference's stated "8.9 to 28.9" raw range.
5. `plate_fit.py`'s printed `fitted_mad` (the best rigid 2D fit found by
   the grid search) is **<= 1.5** grey levels, matching the reference's
   stated "1.0 to 1.5" fitted target.
6. `fitted_mad` is less than half of `raw_mad`, confirming the fit is
   doing real work and not simply reporting two similarly-small numbers.

## Addendum: the negative control (added by the plan owner after review)

Conditions 4 to 6 above are weaker than they look. A rigid 2D fit recovering
a rigid 2D transform is close to a mathematical certainty, so on their own
they cannot really fail. On the reference film the same measurement was
diagnostic, because we did not know whether that surface was a live render or
a plate and the residual collapse is what settled it. Here we build the plate
ourselves, so nothing is being diagnosed.

Build a **second composition** so the measurement discriminates rather than
confirms.

**`OfflineRenderPlateParallax`**, registered in the same lab root, same
duration and fps as `OfflineRenderPlate`, using the **same**
`plate-stand-in.png`. The difference is the motion: render the plate as
**two layers moving at different rates**, which is what a real 3D camera move
produces and what a single rigid transform cannot describe.

- Back layer: the full plate, transformed exactly as in `OfflineRenderPlate`.
- Front layer: the same plate image, scaled to 60% and positioned to overlap
  the measurement box, translating at **2.5x** the back layer's rate in the
  same direction, at 55% opacity.
- Nothing else differs. Same colors, same background, same box geometry.

Run `plate_fit.py` against it with the identical box argument used for
`OfflineRenderPlate`.

**Two further pass conditions, both required:**

7. On `OfflineRenderPlateParallax`, `plate_fit.py`'s `fitted_mad` is
   **> 3.0** grey levels, so the rigid fit visibly fails to explain the
   motion.
8. The parallax composition's `fitted_mad` is **at least 2x** the plate
   composition's `fitted_mad`. This is the condition that matters: it shows
   the measurement separates a plate from a non-plate, which is the actual
   claim being tested.

If condition 7 or 8 fails, do not tune the parallax parameters until they
pass. Report it. A fit that collapses on genuinely non-rigid motion means
`plate_fit.py`'s search is too permissive, and that is a real finding about
the tool rather than a problem with the composition.

**On the stand-in's numbers.** The plate's grain amplitude, gradient shape,
box placement and transform rate are the plan author's reasoned choices aimed
at landing inside the reference's stated bands. They are not measured values.
If the first render misses a band, say so in your report with the measured
number rather than adjusting the composition to hit the target, because the
threshold is the thing under test.

**A note on the first attempt at this task, kept because the failure is
instructive.** The controller amended this plan to add a second negative
control, `OfflineRenderPlateControl`, without noticing that conditions 7 and 8
above already specified one. The duplicate was worse than the original in one
specific way, and that difference is the whole lesson: the original spec says
the front layer must be "positioned to overlap the measurement box", and the
duplicate did not say so. The implementer built the duplicate, its front
layer's highlight never entered the box across the measured window, and the
composite inside the box therefore looked like the back layer alone. The fit
collapsed, `fitted_control` came out at 0.8634, and the control failed to
discriminate.

That is not a finding about `plate_fit.py`, which recovered the authored
transform exactly on the plate. It is a broken experiment: a negative control
whose distinguishing element is outside the region being measured is not
testing anything. **A control must differ from the positive case inside the
measured region, not merely somewhere in the frame.** Build the parallax
composition specified above, with the front layer overlapping the box, and
delete `OfflineRenderPlateControl.tsx` along with its registration.
