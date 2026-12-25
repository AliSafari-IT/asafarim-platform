import { ImageResponse } from "next/og";

export const cardSize = { width: 1200, height: 630 };

/** The Open Graph / Twitter image of the portfolio pages. */
export function socialCard({ title, subtitle, path }: { title: string; subtitle: string; path: string }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          backgroundColor: "#0f172a",
          color: "#f1f5f9",
        }}
      >
        <div style={{ fontSize: 28, color: "#67d3e8" }}>Ali Safari, PhD</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, lineHeight: 1.12, letterSpacing: "-0.02em" }}>{title}</div>
          <div style={{ fontSize: 32, color: "#a9b8cb", marginTop: 24 }}>{subtitle}</div>
        </div>
        <div style={{ fontSize: 26, color: "#a9b8cb" }}>{path}</div>
      </div>
    ),
    cardSize
  );
}
