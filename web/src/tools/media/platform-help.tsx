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

export function OfficialMediaOption({ platformId }: { platformId?: string }) {
  const option = platformId ? officialOptions[platformId] : undefined;
  if (!option) return null;
  return (
    <a className="font-medium text-ink underline underline-offset-2" href={option.url} target="_blank" rel="noreferrer">
      {option.label}
    </a>
  );
}
