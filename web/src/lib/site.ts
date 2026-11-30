export const SITE = {
  name: "UniConvert",
  tagline: "One Platform. Every File. Endless Possibilities.",
  description:
    "Free online PDF, document, image, audio and video tools. Merge, split, compress and convert files — most tools run privately in your browser.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, ""),
};
