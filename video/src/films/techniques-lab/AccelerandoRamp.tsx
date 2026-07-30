import { AbsoluteFill, Series } from "remotion";

/**
 * Catalogue technique 4.7, the accelerando ramp into a metronome: a run of
 * flat-color plate cuts whose hold lengths shrink on a non-uniform schedule
 * down to a floor, then hold that floor exactly. The schedule below is the
 * catalogue's 28 source-frame hold values (see
 * docs/plans/2026-07-30-techniques-lab.md, Task 4, for the full derivation),
 * converted to design frames at 30fps by the catalogue's own 1.2513 factor
 * and rounded half up, matching JavaScript's Math.round. Render fps equals
 * BASE_FPS here, so these are also the exact render-frame durations.
 */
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
