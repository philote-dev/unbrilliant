import { AbsoluteFill } from "remotion";

import { useDesignFrame } from "../../timing";

/**
 * Catalogue technique 5.17, the drift dial: the whole composition
 * translates at a constant, low, un-eased velocity for its entire length.
 * Here only the marker moves (the background stays fixed) so a
 * luma-threshold measurement can isolate the moving element's centroid.
 */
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
