import { ImageResponse } from "next/og";
import { TOOLS } from "@/lib/tools/registry";

export const alt = "UniConvert: file tools for PDFs, documents, images, audio and video";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const browser = TOOLS.filter((t) => t.runtime === "browser").length;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#161719", color: "#f2f2f3" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 56, height: 56, borderRadius: 12, background: "#f2f2f3", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
            <div style={{ width: 24, height: 26, borderLeft: "5px solid #161719", borderRight: "5px solid #161719", borderBottom: "5px solid #161719", borderRadius: "0 0 12px 12px", marginTop: 4 }} />
            <div style={{ position: "absolute", top: 9, right: 10, width: 10, height: 10, borderRadius: 5, background: "#e2876a" }} />
          </div>
          <div style={{ fontSize: 36, fontWeight: 600 }}>UniConvert</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 600, letterSpacing: -2, lineHeight: 1.1 }}>Every file, beautifully handled.</div>
          <div style={{ fontSize: 30, marginTop: 24, color: "#a0a3aa" }}>
            {`${TOOLS.length} tools for PDFs, documents, images, audio and video. ${browser} run in your browser.`}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#a0a3aa" }}>{"PDF · DOCX · XLSX · PPTX · JPG · PNG · HEIC · MP4 · MP3"}</div>
      </div>
    ),
    size,
  );
}
