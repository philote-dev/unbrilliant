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
