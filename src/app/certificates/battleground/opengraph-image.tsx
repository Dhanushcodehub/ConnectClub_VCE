import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Connect Club Battlegrounds certificate lookup";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
          color: "#ffffff",
          background: "linear-gradient(135deg, #08090f 0%, #17102b 55%, #29104b 100%)",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, color: "#c4b5fd", fontSize: 26, fontWeight: 700, letterSpacing: 4 }}>
          <div style={{ display: "flex", width: 56, height: 56, alignItems: "center", justifyContent: "center", borderRadius: 18, background: "#7c3aed", color: "#ffffff", fontSize: 30 }}>✦</div>
          CONNECT CLUB
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ color: "#d8b4fe", fontSize: 24, fontWeight: 700, letterSpacing: 3 }}>BATTLEGROUNDS 2026</div>
          <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.05 }}>Find your certificate</div>
          <div style={{ color: "#cbd5e1", fontSize: 28 }}>Enter your student roll number to view and download it.</div>
        </div>
        <div style={{ display: "flex", color: "#a78bfa", fontSize: 24, fontWeight: 600 }}>connectclubvce.tech/certificates/battleground</div>
      </div>
    ),
    { ...size },
  );
}
