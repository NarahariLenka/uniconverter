export const SITE = {
  name: "UniConvert",
  tagline: "One Platform. Every File. Endless Possibilities.",
  description:
    "Online tools for PDFs, documents, images, audio and video. Most tools run in your browser; a few use a server that deletes files after processing.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, ""),
};
