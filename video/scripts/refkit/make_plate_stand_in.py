#!/usr/bin/env python3
"""Generate the placeholder "plate" PNG for catalogue technique 6.9.

The reference technique (6.9, the offline render shipped as a still) is a
specific dark chrome PNG from a real film (`Raycast-Wallpaper@2x.png`) that
this project does not have and is not trying to reproduce. Plate sourcing is
out of scope for the techniques lab; this script procedurally generates a
stand-in instead, so `OfflineRenderPlate` and `OfflineRenderPlateParallax`
have something to move.

The stand-in is a solid dark base fill with a soft radial "specular"
highlight and fine grain, all deterministic:

- base fill: solid `rgb(6, 6, 9)` across the whole canvas.
- a radial highlight centered at (2100, 500), radius 700px, linear falloff
  from luma 210 at the center to luma 6 at the radius edge, same value on
  all three channels so the highlight itself is neutral. The falloff is
  linear rather than eased or squared so the local gradient slope is
  constant (about 0.29 luma per pixel) everywhere inside the radius, which
  makes the measurement box's response to a translation predictable.
- grain: per-pixel noise in [-4, 4], added identically to all three
  channels of a pixel (so the noise is gray, not colored), drawn from
  `numpy.random.default_rng(42)`, a fixed seed, so this script produces the
  same PNG bytes on every run. The amplitude is kept modest because the
  grain is baked into the still and gets resampled along with everything
  else when the composition scales the plate; a larger amplitude would let
  resampling blur, not the rigid fit's accuracy, dominate the residual that
  `plate_fit.py` measures.

No CLI arguments. Run once by hand; this is not part of the render
pipeline, it produces a checked-in static asset.

Usage:

    python video/scripts/refkit/make_plate_stand_in.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

WIDTH = 2880
HEIGHT = 1620

BASE_RGB = (6, 6, 9)

HIGHLIGHT_CENTER = (2100, 500)
HIGHLIGHT_RADIUS = 700.0
HIGHLIGHT_PEAK_LUMA = 210.0
HIGHLIGHT_EDGE_LUMA = 6.0

GRAIN_SEED = 42
GRAIN_AMPLITUDE = 4

OUT_PATH = Path(__file__).resolve().parents[2] / "public" / "techniques-lab" / "plate-stand-in.png"


def build_plate() -> np.ndarray:
    plate = np.empty((HEIGHT, WIDTH, 3), dtype=np.float64)
    plate[:, :, 0] = BASE_RGB[0]
    plate[:, :, 1] = BASE_RGB[1]
    plate[:, :, 2] = BASE_RGB[2]

    cx, cy = HIGHLIGHT_CENTER
    ys, xs = np.mgrid[0:HEIGHT, 0:WIDTH]
    r = np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2)

    inside = r <= HIGHLIGHT_RADIUS
    frac = np.clip(r / HIGHLIGHT_RADIUS, 0.0, 1.0)
    highlight_luma = HIGHLIGHT_PEAK_LUMA + frac * (HIGHLIGHT_EDGE_LUMA - HIGHLIGHT_PEAK_LUMA)

    for c in range(3):
        channel = plate[:, :, c]
        channel[inside] = highlight_luma[inside]

    rng = np.random.default_rng(GRAIN_SEED)
    grain = rng.integers(-GRAIN_AMPLITUDE, GRAIN_AMPLITUDE + 1, size=(HEIGHT, WIDTH))
    for c in range(3):
        plate[:, :, c] += grain

    plate = np.clip(plate, 0, 255).astype(np.uint8)
    return plate


def main() -> None:
    plate = build_plate()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(plate, mode="RGB").save(OUT_PATH)
    print(f"wrote {OUT_PATH} ({plate.shape[1]}x{plate.shape[0]})")


if __name__ == "__main__":
    main()
