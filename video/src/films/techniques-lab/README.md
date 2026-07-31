# Techniques lab

Five Remotion compositions, each an isolated demo of one motion-design
technique pulled from the catalogue of 74 text and transition techniques
extracted by measuring twenty-five real product films frame by frame (see
`docs/plans/2026-07-30-techniques-lab.md` for the full plan and derivations,
and `docs/plans/2026-07-28-text-and-transitions.md` for the source catalogue
where it exists). Four Python scripts, in `video/scripts/refkit/`, measure the
lab's own renders against numbers taken from those films.

**The defining claim of this lab: every pass condition below is a measurement
of the render, not a judgement.** Each row of the table names the exact
command that produces the number, and the number is the one actually printed
by that command against the render committed (or reproducible) in this
worktree.

This root is private, kept out of `src/Root.tsx` (the "private lab root"
pattern already used by `video/src/films/spatial/lab/`). Point the Remotion
CLI at `src/films/techniques-lab/entry.ts`, not `src/index.ts`, to render
anything here.

All commands below assume two shells: one `cd`'d into `video/` for the
Remotion CLI (render and still commands), and one at the repository root with
the sandbox virtualenv active for the Python measurement scripts:

```bash
source video/sandbox/.venv/bin/activate
```

## Compositions

| Composition | Technique | Measured | Pass condition |
| --- | --- | --- | --- |
| `LabPing` | harness smoke test, static | n/a | renders non-empty |
| `DriftDial` | 5.17, the drift dial | 2.5006% of frame height per second, R2 1.000000 | rate in 1.0 to 4.0%, R2 at least 0.96 |
| `VelocitySwap` | 5.18, the velocity-preserving swap | pre -7.9994, post -7.9912 px/s, R2 0.999985 and 0.999977, agreeing to 0.0082; content change exactly one frame (MAD 190.0 on the 74-75 pair, 0.0000 on all others) | both slopes -8.10 to -7.90, R2 at least 0.999, the two agreeing within 0.10 px/s, exactly one frame pair above MAD 50 |
| `AccelerandoRamp` | 4.7, the accelerando ramp into a metronome | 27 cut positions and 28 hold lengths reproduced exactly, zero drift on the run of seven and the run of five | exact integer match on both lists |
| `OfflineRenderPlate` | 6.9, the offline render as a still | raw_mad 5.8019, fitted_mad 1.1178, fit recovered the authored transform exactly | fitted under 1.5 and under half of raw. **raw_mad misses its 8.0 floor** |
| `OfflineRenderPlateParallax` | negative control for 6.9 | raw_mad 12.9015, fitted_mad 1.4326 | fitted should exceed 3.0 and 2x the plate's. **It does not** |

### `LabPing`

The harness smoke test: a single static circle on a fixed background, no
motion, no measurement beyond "did anything render at all."

```bash
cd video
npx tsc --noEmit
npx remotion still src/films/techniques-lab/entry.ts LabPing out/techniques-lab/lab-ping.png --frame=15
```

Pass condition: the still succeeds and produces a non-empty PNG showing a
light circle roughly centered on a dark background.

### `DriftDial`

Catalogue 5.17: the whole composition translates at a constant, low, un-eased
velocity for its entire length. Here a single marker moves upward at 27 px/s
against a fixed 1080px-tall frame, 2.5% of frame height per second, chosen to
sit inside the reference's 1% to 4% usable band.

```bash
cd video
npx remotion render src/films/techniques-lab/entry.ts DriftDial out/techniques-lab/drift-dial.mp4
cd ..
python video/scripts/refkit/drift_fit.py video/out/techniques-lab/drift-dial.mp4 --frames 0,30,60,90,120,149 --axis y
```

Measured: rate 2.5006% of frame height per second, R2 1.000000. Pass
condition: rate between 1.0 and 4.0%, R2 at least 0.96 (the reference's
lowest recorded fit, Linear Agent shot 5).

### `VelocitySwap`

Catalogue 5.18: a card's content re-lays-out completely on a single frame
while a camera-like translation continues at an unchanged rate straight
through that frame. A marker moves horizontally at a constant rate
throughout; a fixed card flips its fill color exactly once, at frame 75.

```bash
cd video
npx remotion render src/films/techniques-lab/entry.ts VelocitySwap out/techniques-lab/velocity-swap.mp4
cd ..
python video/scripts/refkit/swap_check.py rate video/out/techniques-lab/velocity-swap.mp4 --frames 0,15,30,45,60 --axis x --thresh 230
python video/scripts/refkit/swap_check.py rate video/out/techniques-lab/velocity-swap.mp4 --frames 90,105,120,135,149 --axis x --thresh 230
python video/scripts/refkit/swap_check.py content video/out/techniques-lab/velocity-swap.mp4 --frames 72,73,74,75,76,77,78 --box 760,490,400,100
```

Measured: pre-swap slope -7.9994 px/s (R2 0.999985), post-swap slope -7.9912
px/s (R2 0.999977), agreeing to within 0.0082 px/s. Content check: MAD 190.0
on the 74-75 pair, 0.0000 on every other consecutive pair in the run.

Pass condition: both slopes between -8.10 and -7.90 px/s, both R2 at least
0.999, the two slopes agreeing within 0.10 px/s, and exactly one consecutive
frame pair above MAD 50 (the rest under MAD 3.0). The `--thresh 230` on both
`rate` calls is load-bearing, not cosmetic: a whole-frame centroid at the
default threshold of 200 locks onto the swapped card (40000 pixels at luma
210) instead of the 48px marker (1740 pixels at luma 255) the instant the
card appears, and reports a slope near zero. See `swap_check.py`'s own
docstring for the full trap.

### `AccelerandoRamp`

Catalogue 4.7: a run of flat-color plate cuts whose hold lengths shrink on a
non-uniform schedule down to a floor, then hold that floor exactly. 28 plates,
alternating `#141414` and `#F2F2F2`, with hold lengths derived from the
catalogue's 28 source-frame values converted to design frames at 30fps (full
derivation in `docs/plans/2026-07-30-techniques-lab.md`, Task 4).

```bash
cd video
npx remotion render src/films/techniques-lab/entry.ts AccelerandoRamp out/techniques-lab/accelerando-ramp.mp4
cd ..
python video/scripts/refkit/hold_check.py video/out/techniques-lab/accelerando-ramp.mp4
```

Measured: all 27 cut positions and all 28 hold lengths reproduced exactly,
including the terminal runs (five consecutive 6-frame holds, then seven
consecutive 5-frame holds) with zero drift. Pass condition: exact integer
match on both the `cut_frames` and `hold_lengths` lists against the schedule
authored into the component.

**The frame-rate rule this lab discovered.** Converting the source catalogue's
hold schedule (measured at 23.976fps) to this composition's 30fps required
converting each hold length independently and rounding it on its own
(`Math.round`, half up), not converting the cumulative cut positions and
taking successive differences. Rounding cumulative positions preserves the
total duration but jitters individual run lengths by a frame here and there,
because each position's rounding error is independent of its neighbours'. The
technique's meaning lives entirely in the runs being exact (five holds of one
length, then seven of another, with zero drift), so a total-duration-only
guarantee is the wrong invariant to preserve. Round the holds, not the
positions, whenever converting a schedule like this between frame rates.

### `OfflineRenderPlate` and `OfflineRenderPlateParallax`

Catalogue 6.9: a still image (a "plate") moved by a rigid 2D transform (scale
plus translation) reads as a lit, moving, photographic surface rather than a
drawn one. `OfflineRenderPlate` moves a single procedurally-generated
placeholder PNG (`video/public/techniques-lab/plate-stand-in.png`, regenerated
by `make_plate_stand_in.py`) with `scale(s(t)) translate(dx(t), dy(t))`.
`OfflineRenderPlateParallax` is the negative control: the same plate rendered
as two layers moving at different rates, which is what a real 3D camera move
produces and what no single rigid transform can describe.

```bash
python video/scripts/refkit/make_plate_stand_in.py
cd video
npx remotion render src/films/techniques-lab/entry.ts OfflineRenderPlate out/techniques-lab/offline-render-plate.mp4
npx remotion render src/films/techniques-lab/entry.ts OfflineRenderPlateParallax out/techniques-lab/offline-render-plate-parallax.mp4
cd ..
python video/scripts/refkit/plate_fit.py video/out/techniques-lab/offline-render-plate.mp4 0.0 2.0 --box 1300,50,500,400
python video/scripts/refkit/plate_fit.py video/out/techniques-lab/offline-render-plate-parallax.mp4 0.0 2.0 --box 1300,50,500,400
```

Measured, plate: raw_mad 5.8019, fitted_mad 1.1178. The fit recovered the
authored transform exactly (best fit scale 1.060, dx -40, dy -16, matching
the composition's own `s(2.0)=1.06`, `dx(2.0)=-40`, `dy(2.0)=-16` values at
frame 60 to the grid's own resolution). Pass condition: fitted_mad under 1.5 and under
half of raw_mad. **raw_mad misses its stated 8.0 floor** (the catalogue's
range is 8.9 to 28.9): honestly reported, not tuned away. The plate's grain
amplitude, gradient shape, box placement, and transform rate were the plan
author's reasoned choices aimed at the reference's stated bands; they are not
measured values pulled from a real film, since this project has no copy of
the reference's own plate asset. Fixing this would mean re-tuning the
stand-in's transform rate or grain until raw_mad clears 8.0, which was not
done here because the threshold under test should stay the threshold, not be
adjusted to match a convenient render.

Measured, parallax: raw_mad 12.9015, fitted_mad 1.4326. Pass condition: the
control's fitted_mad should exceed 3.0, and should be at least 2x the plate's
fitted_mad (1.4326 against a required floor of 2.2356). **It does not.** This
is a real finding, not a bug to patch: the two-layer parallax's residual
collapses almost as well as the genuine plate's, so on this content the
rigid-fit residual-collapse test, the same kind of test that identified the
reference film's surface as a plate, cannot separate a plate from a two-layer
parallax.

The likely reason is the plate's own content. The measurement box sits inside
a smooth radial gradient with a constant local slope; a smooth gradient is
close to linear over the box's span, and a rigid 2D transform can locally
approximate a second, differently-moving smooth gradient layered on top of it
almost as well as it fits the true single-layer motion, because there is no
sharp nonlinearity in the box for the two layers' different rates to visibly
disagree about. The refinement worth testing next is whether the discriminant
is a nonlinearity entering the measured box (a falloff edge, a hard highlight
boundary) rather than raw translation magnitude: if a nonlinear feature moved
through the box at the front layer's 2.5x rate, a rigid fit tuned to the back
layer's rate should show a visibly worse residual than it does here. This is
**untested** in this lab; the current box and plate content do not exercise
it.

## Regenerating the plate asset

`video/public/techniques-lab/plate-stand-in.png` is checked into git and does
not need regenerating to reproduce the measurements above. `make_plate_stand_in.py`
is fully deterministic (seeded `numpy.random.default_rng(42)`, no CLI
arguments), so re-running it reproduces the identical PNG bytes if it is ever
regenerated.

## Known, deliberate non-fixes

A whole-branch review raised these and each was left alone on purpose:

- `DriftDial`'s `frame / 30` (not `useDesignFrame()`'s own fps) is correct
  given how `useDesignFrame()` is defined; it is not a hardcoded-fps bug.
- `swap_check.py`'s bare `int()` frame parsing is intentionally unguarded;
  malformed input is expected to raise, not to be caught and re-reported.
- `swap_check.py content`'s `--fps` argument is unused, kept only for
  symmetry with `rate`'s flag surface; documented as intentional in its own
  help text.
- The marker fill color drifts between `#FFFFFF` (some compositions) and
  `#F2F2F2` (others); both read as "pure white" against the `#141414`
  background at the luma thresholds these scripts use, so the drift does not
  affect any measurement.
- `LabPing` has no docstring; it is a three-line smoke test with nothing to
  document beyond what its own code already says.
