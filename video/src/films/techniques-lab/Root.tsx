import { Composition } from "remotion";

import { ACCELERANDO_RAMP_TOTAL, AccelerandoRamp } from "./AccelerandoRamp";
import { DRIFT_DIAL_TOTAL, DriftDial } from "./DriftDial";
import { LAB_PING_TOTAL, LabPing } from "./LabPing";
import {
  OFFLINE_RENDER_PLATE_TOTAL,
  OfflineRenderPlate,
} from "./OfflineRenderPlate";
import {
  OFFLINE_RENDER_PLATE_PARALLAX_TOTAL,
  OfflineRenderPlateParallax,
} from "./OfflineRenderPlateParallax";
import { VELOCITY_SWAP_TOTAL, VelocitySwap } from "./VelocitySwap";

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
    <Composition
      id="DriftDial"
      component={DriftDial}
      durationInFrames={DRIFT_DIAL_TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
    <Composition
      id="VelocitySwap"
      component={VelocitySwap}
      durationInFrames={VELOCITY_SWAP_TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
    <Composition
      id="AccelerandoRamp"
      component={AccelerandoRamp}
      durationInFrames={ACCELERANDO_RAMP_TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
    <Composition
      id="OfflineRenderPlate"
      component={OfflineRenderPlate}
      durationInFrames={OFFLINE_RENDER_PLATE_TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
    <Composition
      id="OfflineRenderPlateParallax"
      component={OfflineRenderPlateParallax}
      durationInFrames={OFFLINE_RENDER_PLATE_PARALLAX_TOTAL}
      fps={30}
      width={1920}
      height={1080}
    />
  </>
);
