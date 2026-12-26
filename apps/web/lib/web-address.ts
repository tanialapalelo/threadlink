// Finds the web address in what people paste or share. Phones often put it
// inside a sentence.

export function findAddress(text: string): string | null {
  const inText = /https?:\/\/[^\s<>"]+/i.exec(text)?.[0];
  if (inText) return valid(withoutEnding(inText));
  const typed = text.trim();
  // "youtube.com/watch", as people type it.
  if (/^[^\s/@:]+\.[^\s/@:.]{2,}(:\d+)?([/?#]\S*)?$/.test(typed)) return valid(`https://${typed}`);
  return null;
}

/** The first address in any of the texts. */
export function firstAddress(texts: (string | null)[]): string | null {
  for (const text of texts) {
    const found = text && findAddress(text);
    if (found) return found;
  }
  return null;
}

// The full stop or bracket after an address belongs to the sentence, unless
// the bracket was opened inside the address.
function withoutEnding(address: string): string {
  let end = address;
  for (;;) {
    const last = end.at(-1) ?? "";
    const closesOwn = last === ")" && end.split("(").length >= end.split(")").length;
    if (!/[.,;:!?'")\]}’”]/.test(last) || closesOwn) return end;
    end = end.slice(0, -1);
  }
}

function valid(address: string): string | null {
  return URL.canParse(address) ? address : null;
}

const apps: Record<string, string> = {
  "youtube.com": "YouTube",
  "youtu.be": "YouTube",
  "instagram.com": "Instagram",
  "tiktok.com": "TikTok",
  "spotify.com": "Spotify",
  "open.spotify.com": "Spotify",
  "x.com": "X",
  "twitter.com": "X",
  "reddit.com": "Reddit",
  "pinterest.com": "Pinterest",
  "medium.com": "Medium",
  "github.com": "GitHub",
  "netflix.com": "Netflix",
  "podcasts.apple.com": "Apple Podcasts",
  "music.apple.com": "Apple Music",
  "maps.app.goo.gl": "Google Maps",
};

/** The app that opens links of this domain, if people know it by name. */
export function appName(domain: string): string | null {
  return apps[domain.replace(/^(www|m)\./, "")] ?? null;
}

/** Whether it is safe to put in a link: never `javascript:` and the like. */
export function isWebAddress(address: string): boolean {
  return /^https?:\/\//i.test(address);
}
