import type { PlatformInfo } from "@/lib/platforms";

const compatibility: Record<string, string> = {
  youtube: "Hosted requests have been refused for some videos.",
  facebook: "A public video download has been verified. Availability varies by post.",
  wikimedia: "MP4 and MP3 downloads have been verified for tested files.",
  archive: "An audio download has been verified for a tested item.",
  direct: "MP4 and MP3 downloads have been verified for tested files. The file host can restrict access.",
  instagram: "A tested reel required sign-in.",
  vimeo: "Tested videos required sign-in.",
  reddit: "A tested post required sign-in.",
  dailymotion: "A tested video required a connection type the server cannot use.",
  twitter: "Extraction failed for a tested post.",
  ted: "Inspection has been verified for a tested talk. Downloads remain unverified.",
};

const metaExport = {
  label: "Export your media in Meta Accounts Center",
  url: "https://about.fb.com/news/2023/10/manage-your-information-across-apps/",
};

const officialOptions: Record<string, { label: string; url: string }> = {
  youtube: {
    label: "Export your uploads with YouTube Studio or Takeout",
    url: "https://support.google.com/youtube/answer/56100",
  },
  facebook: metaExport,
  instagram: metaExport,
  tiktok: {
    label: "Use TikTok’s creator-enabled Save video option",
    url: "https://support.tiktok.com/en/using-tiktok/exploring-videos/saving-videos",
  },
  vimeo: {
    label: "Use Vimeo’s creator-enabled download option",
    url: "https://help.vimeo.com/hc/en-us/articles/12426006405265",
  },
  twitter: {
    label: "Export your media from your X archive",
    url: "https://help.x.com/en/managing-your-account/how-to-download-your-x-archive",
  },
};

export function platformHint(platform: PlatformInfo | null) {
  if (!platform) return "Availability depends on the source and your download permissions.";
  if (platform.id === "unknown") return "This source is outside the platform list. Try a direct audio or video file link.";
  return `${platform.name}. ${compatibility[platform.id] ?? "Hosted downloads remain unverified."}`;
}

export function OfficialMediaOption({ platformId }: { platformId?: string }) {
  const option = platformId ? officialOptions[platformId] : undefined;
  if (!option) return null;
  return (
    <a className="font-medium text-ink underline underline-offset-2" href={option.url} target="_blank" rel="noreferrer">
      {option.label}
    </a>
  );
}
