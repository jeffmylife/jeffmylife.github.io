import { ImageResponse } from "next/og";
import { SITE } from "@/content/site";

export const dynamic = "force-static";

export const alt = `${SITE.name} — ${SITE.tagline}`;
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
          padding: "72px 84px",
          backgroundColor: "#faf8f4",
          color: "#191815",
          borderTop: "10px solid #1d4e6b",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 22,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "#857f74",
          }}
        >
          <span>jeffreylemoine.com</span>
          <span>Research · Writing · Systems</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              fontSize: 72,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: "-0.02em",
            }}
          >
            {SITE.name}
          </div>
          <div
            style={{
              fontSize: 32,
              lineHeight: 1.4,
              color: "#5c574e",
              maxWidth: 960,
            }}
          >
            {SITE.bio}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            borderTop: "1px solid #e2dcd0",
            paddingTop: 24,
            fontSize: 22,
            color: "#1d4e6b",
          }}
        >
          {SITE.tagline}
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
