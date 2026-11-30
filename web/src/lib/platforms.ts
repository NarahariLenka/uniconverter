/**
 * Client-side platform detection for instant feedback. The server performs
 * the authoritative check (and SSRF validation) — this is UX only.
 */
export interface PlatformInfo {
  id: string;
  name: string;
}

const PLATFORMS: { id: string; name: string; hosts: string[] }[] = [
  { id: "youtube", name: "YouTube", hosts: ["youtube.com", "youtu.be", "youtube-nocookie.com"] },
  { id: "vimeo", name: "Vimeo", hosts: ["vimeo.com"] },
  { id: "dailymotion", name: "Dailymotion", hosts: ["dailymotion.com", "dai.ly"] },
  { id: "reddit", name: "Reddit", hosts: ["reddit.com", "redd.it"] },
  { id: "twitter", name: "X / Twitter", hosts: ["twitter.com", "x.com"] },
  { id: "tiktok", name: "TikTok", hosts: ["tiktok.com"] },
  { id: "instagram", name: "Instagram", hosts: ["instagram.com"] },
  { id: "facebook", name: "Facebook", hosts: ["facebook.com", "fb.watch"] },
  { id: "archive", name: "Internet Archive", hosts: ["archive.org"] },
  { id: "wikimedia", name: "Wikimedia Commons", hosts: ["commons.wikimedia.org", "upload.wikimedia.org"] },
  { id: "ted", name: "TED", hosts: ["ted.com"] },
];

const DIRECT_EXT = /\.(mp4|m4v|webm|mov|mkv|mp3|m4a|aac|wav|ogg|oga|ogv|flac|opus)$/i;

export function parseUrl(input: string): URL | null {
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    if (u.username || u.password) return null;
    return u;
  } catch {
    return null;
  }
}

export function detectPlatform(input: string): PlatformInfo | null {
  const u = parseUrl(input);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  for (const p of PLATFORMS) {
    if (p.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return { id: p.id, name: p.name };
  }
  if (DIRECT_EXT.test(u.pathname)) return { id: "direct", name: "Direct media link" };
  return { id: "unknown", name: "Unrecognised site" };
}

export const SUPPORTED_PLATFORMS = PLATFORMS.map((p) => p.name);
