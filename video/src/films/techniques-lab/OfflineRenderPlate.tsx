import { AbsoluteFill, Img, staticFile } from "remotion";

import { useDesignFrame } from "../../timing";

/**
 * Catalogue technique 6.9, the offline render shipped as a still: a still
 * image (a "plate") moved by a rigid 2D transform (scale plus translation),
 * which is what makes a flat PNG read as a lit, moving, photographic
 * surface rather than a drawn one. `plate_fit.py` measures whether a rigid
 * 2D fit collapses the raw pixel difference between two frames of this
 * render, the way the reference's fit does on the real chrome plate.
 *
 * The plate asset is a procedurally generated stand-in
 * (`video/public/techniques-lab/plate-stand-in.png`), not the reference's
 * own `Raycast-Wallpaper@2x.png`; plate sourcing is out of scope here, only
 * the mechanic (a still moved rigidly) is under test.
 */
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
