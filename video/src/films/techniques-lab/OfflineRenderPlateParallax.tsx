import { AbsoluteFill, Img, staticFile } from "remotion";

import { useDesignFrame } from "../../timing";

/**
 * Negative control for catalogue technique 6.9. A rigid 2D fit recovering a
 * rigid 2D transform is close to a mathematical certainty, so
 * `OfflineRenderPlate` alone cannot show `plate_fit.py` failing to collapse
 * a residual, only succeeding. This composition composites the same plate
 * PNG as two layers moving at different rates, which is what a real camera
 * move through a three-dimensional scene produces and what no single
 * scale-plus-translation can describe.
 *
 * Back layer: identical position and transform to `OfflineRenderPlate`.
 * Front layer: the same plate scaled to 60%, translating at 2.5x the back
 * layer's rate in the same direction, at 55% opacity.
 *
 * The front layer's base position is chosen so its own highlight, not just
 * some part of its flat fill, sits inside the `1300,50,500,400`
 * measurement box for the whole 0 to 2s window `plate_fit.py` measures, not
 * only at frame 0: at 60% scale and translating at 2.5x the back layer's
 * rate, the front layer's highlight travels from frame position
 * (1580, 262) at t=0s through (1550, 250) at t=1s to (1520, 238) at t=2s,
 * staying well inside the box the entire time (the box spans x 1300-1800,
 * y 50-450). A control whose distinguishing content sits outside the
 * measured region tests nothing; the highlight is the plate's highest
 * contrast feature, so keeping it inside the box for the whole window is
 * what gives the fit a genuine, strong non-rigid signal to fail against,
 * rather than a fit that only sees the back layer's own content and
 * collapses onto the back layer's transform by default.
 */
export const OFFLINE_RENDER_PLATE_PARALLAX_TOTAL = 150;

export const OfflineRenderPlateParallax: React.FC = () => {
  const frame = useDesignFrame();
  const t = frame / 30;

  const backScale = 1.0 + 0.03 * t;
  const backDx = -20 * t;
  const backDy = -8 * t;

  const frontDx = 2.5 * backDx;
  const frontDy = 2.5 * backDy;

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
          left: -256,
          top: -362,
          width: 2880,
          height: 1620,
          opacity: 0.55,
          transform: `scale(0.6) translate(${frontDx}px, ${frontDy}px)`,
        }}
      />
    </AbsoluteFill>
  );
};
