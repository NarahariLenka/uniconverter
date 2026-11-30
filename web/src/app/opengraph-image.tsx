import { ImageResponse } from "next/og";
import { TOOLS } from "@/lib/tools/registry";

export const alt = "UniConvert — One Platform. Every File. Endless Possibilities.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const formats = ["PDF", "DOCX", "XLSX", "JPG", "PNG", "HEIC", "MP4", "MP3", "GIF"];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0e1014", color: "#fbfaf8" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "#fbfaf8", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
            <div style={{ width: 28, height: 30, borderLeft: "6px solid #0e1014", borderRight: "6px solid #0e1014", borderBottom: "6px solid #0e1014", borderRadius: "0 0 14px 14px", marginTop: 6 }} />
            <div style={{ position: "absolute", top: 10, right: 12, width: 12, height: 12, borderRadius: 6, background: "#e8492a" }} />
          </div>
          <div style={{ fontSize: 40, fontWeight: 600 }}>UniConvert</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 600, letterSpacing: -3, lineHeight: 1.05 }}>Every file,</div>
          <div style={{ fontSize: 76, fontWeight: 600, letterSpacing: -3, lineHeight: 1.05, color: "#ff6a47" }}>beautifully handled.</div>
          <div style={{ fontSize: 30, marginTop: 24, color: "#b9bdc6" }}>{`${TOOLS.length} free tools for PDFs, documents, images, audio & video — private by design.`}</div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {formats.map((f) => (
            <div key={f} style={{ border: "2px solid #2a2e37", borderRadius: 12, padding: "8px 16px", fontSize: 22, color: "#d5d7dc" }}>
              {`.${f.toLowerCase()}`}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
