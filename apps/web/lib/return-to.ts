// Where sign-in sends the person afterwards. The address comes from the URL, so
// anyone can write it: only a page of this app is accepted, never another site.

const fallback = "/feed";
// Only used to parse the address; it never leaves this file.
const base = "http://threadlink.invalid";

export function returnTo(next: string | string[] | undefined): string {
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  // "//other.site" and "/\other.site" parse to another host.
  if (url.origin !== base) return fallback;
  if (url.pathname === "/signin" || url.pathname.startsWith("/api/") || url.pathname === "/api") return fallback;
  const page = url.pathname + url.search + url.hash;
  // Dot segments can collapse to "//other.site" ("/.//other.site"), so the result
  // must pass the same check as the input.
  if (page.startsWith("//") || new URL(page, base).origin !== base) return fallback;
  return page;
}

/** The sign-in page, set to return to `page`. `ended` shows "You were signed out". */
export function signInAddress(page: string, { ended = false } = {}): string {
  const params = new URLSearchParams({ next: page });
  if (ended) params.set("ended", "1");
  return `/signin?${params}`;
}
