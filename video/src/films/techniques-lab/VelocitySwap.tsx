import { AbsoluteFill } from "remotion";

import { useDesignFrame } from "../../timing";

/**
 * Catalogue technique 5.18, the velocity-preserving swap: a card's content
 * re-lays-out completely on a single frame while a camera-like translation
 * continues at an unchanged rate straight through that frame. The marker
 * here represents "the camera" and never pauses or re-accelerates; the
 * fixed card flips its fill color on exactly one frame to stand in for a
 * full content re-layout, deliberately using a flat color flip so the
 * swap's timing is unambiguous under measurement.
 */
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
