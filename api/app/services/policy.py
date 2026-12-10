"""Which sites are supported and under what conditions downloads are offered.

Policy modes
  allowed      Content on the site is openly licensed for reuse.
  attestation  The user must confirm they own the content or have permission.
  license      Downloadable only when the item itself carries a reuse licence
               (YouTube: Creative Commons). Otherwise blocked with official
               alternatives.

Only the listed yt-dlp extractors are ever enabled (never the "generic"
extractor), so a submitted URL cannot make the server crawl arbitrary sites.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Platform:
    id: str
    name: str
    domains: tuple[str, ...]
    extractors: tuple[str, ...]
    mode: str  # allowed | attestation | license
    note: str
    alternatives: tuple[tuple[str, str], ...] = field(default_factory=tuple)


PLATFORMS: tuple[Platform, ...] = (
    Platform(
        "youtube", "YouTube", ("youtube.com", "youtu.be", "youtube-nocookie.com"), ("youtube",), "license",
        "YouTube's Terms of Service only permit downloading where YouTube provides a download option or the uploader has licensed the video for reuse.",
        (
            ("YouTube Premium offline downloads (official)", "https://support.google.com/youtube/answer/6308116"),
            ("Download your own uploads in YouTube Studio", "https://support.google.com/youtube/answer/56100"),
        ),
    ),
    Platform(
        "vimeo", "Vimeo", ("vimeo.com",), ("vimeo",), "attestation",
        "Vimeo creators can enable downloads; only download videos you own or are permitted to save.",
        (("Use Vimeo's Download button when the creator enabled it", "https://help.vimeo.com/hc/en-us/articles/12426006405265"),),
    ),
    Platform("dailymotion", "Dailymotion", ("dailymotion.com", "dai.ly"), ("dailymotion",), "attestation", "Only download videos you own or are permitted to save."),
    Platform("reddit", "Reddit", ("reddit.com", "redd.it"), ("reddit",), "attestation", "Only download media you posted or are permitted to save."),
    Platform(
        "twitter", "X / Twitter", ("twitter.com", "x.com"), ("twitter",), "attestation",
        "Only download media you posted or are permitted to save. Protected accounts are never accessed.",
        (("Download an archive of your own X data", "https://help.x.com/en/managing-your-account/how-to-download-your-x-archive"),),
    ),
    Platform(
        "tiktok", "TikTok", ("tiktok.com",), ("tiktok", r"vm\.tiktok"), "attestation",
        "Only download videos you made or are permitted to save.",
        (("Use TikTok's built-in Save video option (if the creator allows it)", "https://support.tiktok.com/en/using-tiktok/exploring-videos/saving-videos"),),
    ),
    Platform(
        "instagram", "Instagram", ("instagram.com",), ("instagram",), "attestation",
        "Only download media you posted or are permitted to save. Most Instagram content requires login, which this service never uses, so many links will not work.",
        (("Download a copy of your own Instagram data", "https://help.instagram.com/181231772500920"),),
    ),
    Platform(
        "facebook", "Facebook", ("facebook.com", "fb.watch"), ("facebook", "facebook:reel"), "attestation",
        "Only download public videos you posted or are permitted to save. Private and login-only videos are never accessed.",
        (("Download your own Facebook information", "https://www.facebook.com/help/212802592074644"),),
    ),
    Platform("archive", "Internet Archive", ("archive.org",), ("archive.org",), "attestation", "Licences vary per item on the Internet Archive — check the item's rights statement."),
    Platform("wikimedia", "Wikimedia Commons", ("commons.wikimedia.org",), ("wikimedia.org",), "allowed", "All media on Wikimedia Commons is freely licensed. Remember to credit the author as the licence requires."),
    Platform("ted", "TED", ("ted.com",), ("tedtalk",), "allowed", "TED Talks are licensed CC BY–NC–ND 4.0: free for personal, non-commercial use with attribution."),
)

DIRECT_EXTENSIONS = (".mp4", ".m4v", ".webm", ".mov", ".mkv", ".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".ogv", ".flac", ".opus")


def match_platform(url: str) -> Platform | None:
    host = (urlsplit(url).hostname or "").lower()
    for p in PLATFORMS:
        if any(host == d or host.endswith("." + d) for d in p.domains):
            return p
    return None


def is_direct_media(url: str) -> bool:
    return urlsplit(url).path.lower().endswith(DIRECT_EXTENSIONS)


def decide(platform: Platform | None, info: dict | None) -> dict:
    """Return the download policy and an optional machine-readable block reason."""
    if platform is None:
        return {
            "status": "attestation",
            "reason": "Direct media link. Only download files you own or are permitted to save.",
            "alternatives": [],
        }
    alts = [{"label": label, "url": url} for label, url in platform.alternatives]
    if platform.mode == "allowed":
        return {"status": "allowed", "reason": platform.note, "alternatives": []}
    if platform.mode == "license":
        value = (info or {}).get("license")
        licence = " ".join(value.split()) if isinstance(value, str) else ""
        if licence.casefold() in {
            "creative commons attribution",
            "creative commons attribution license",
            "creative commons attribution license (reuse allowed)",
        }:
            return {
                "status": "allowed",
                "reason": f"The uploader published this video under a Creative Commons licence ({licence}). Follow its attribution terms.",
                "alternatives": [],
            }
        if not licence:
            code = "license-unverified"
            reason = "The source metadata did not confirm a Creative Commons Attribution license for this video."
        else:
            code = "license-restricted"
            reason = "The reported license does not meet UniConvert's Creative Commons Attribution requirement."
        return {"status": "blocked", "code": code, "reason": reason, "alternatives": alts}
    return {"status": "attestation", "reason": platform.note, "alternatives": alts}
