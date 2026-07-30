import { AbsoluteFill, Img, staticFile } from "remotion";

import { useDesignFrame } from "../../timing";

/**
 * Negative control for catalogue technique 6.9. A rigid 2D fit recovering a
 * rigid 2D transform is close to a mathematical certainty, so
 * `OfflineRenderPlate` alone cannot show `plate_fit.py` failing to
 * collapse a residual, only succeeding. This composition composites the
 * same plate PNG as two layers moving at different rates, which is what a
 * real camera move through a three-dimensional scene produces and what no
 * single scale-plus-translation can describe. `plate_fit.py`'s grid search
 * is expected to refuse to collapse the residual here, which is the
 * discrimination that makes the plate's own passing measurement mean
 * something rather than being a tautology.
 *
 * Background layer: identical position and transform to `OfflineRenderPlate`.
 * Foreground layer: the same file, mirrored (`scaleX(-1)`) so its grain and
 * highlight do not simply align with the background copy, at half opacity
 * and a different rate and direction (roughly 2.75x the background's speed,
 * opposite sign).
 */
export const OFFLINE_RENDER_PLATE_CONTROL_TOTAL = 150;

export const OfflineRenderPlateControl: React.FC = () => {
  const frame = useDesignFrame();
  const t = frame / 30;

  const backScale = 1.0 + 0.03 * t;
  const backDx = -20 * t;
  const backDy = -8 * t;

  const frontScale = 1.0 + 0.005 * t;
  const frontDx = 55 * t;
  const frontDy = 22 * t;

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
          transform: `scale(${backScale}) translate(${backDx}px, ${backDy}px)`,
        }}
      />
      <Img
        src={staticFile("techniques-lab/plate-stand-in.png")}
        style={{
          position: "absolute",
          left: -480,
          top: -270,
          width: 2880,
          height: 1620,
          opacity: 0.5,
          transform: `scaleX(-1) scale(${frontScale}) translate(${frontDx}px, ${frontDy}px)`,
        }}
      />
    </AbsoluteFill>
  );
};
