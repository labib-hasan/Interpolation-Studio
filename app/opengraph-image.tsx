import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};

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
          background:
            "radial-gradient(circle at top left, rgba(34,211,238,0.42), transparent 35%), radial-gradient(circle at right center, rgba(251,191,36,0.22), transparent 30%), linear-gradient(160deg, #07111b 0%, #102437 55%, #0f172a 100%)",
          color: "#f8fafc",
          padding: "68px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 24,
            letterSpacing: "0.32em",
            textTransform: "uppercase",
            opacity: 0.8,
          }}
        >
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 999,
              background: "#22d3ee",
            }}
          />
          Premium interpolation workbench
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 86, fontWeight: 700, lineHeight: 1.02, maxWidth: 930 }}>
            Interpolation Studio Pro
          </div>
          <div
            style={{
              fontSize: 34,
              lineHeight: 1.35,
              maxWidth: 880,
              color: "rgba(226,232,240,0.92)",
            }}
          >
            Compare algorithms, benchmark against reference curves, and export polished visual
            analysis from a single premium cockpit.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 16,
            fontSize: 22,
          }}
        >
          {["Compare mode", "Validation scoring", "PNG + CSV exports"].map((label) => (
            <div
              key={label}
              style={{
                border: "1px solid rgba(255,255,255,0.18)",
                borderRadius: 999,
                padding: "12px 22px",
                background: "rgba(255,255,255,0.08)",
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    size
  );
}
