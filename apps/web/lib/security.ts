// The headers that limit what a page may load and do.

const google = "https://accounts.google.com/gsi/";

/** `development` allows what the tools of `next dev` need. */
export function contentSecurityPolicy(nonce: string, development: boolean): string {
  return Object.entries({
    "default-src": "'self'",
    // Only scripts of this answer, and what they load themselves: Google's
    // sign-in script is one of those. Its address is for older browsers.
    "script-src": `'self' 'nonce-${nonce}' 'strict-dynamic' ${google}client${development ? " 'unsafe-eval'" : ""}`,
    // Google's button and React both write styles into the page.
    "style-src": `'self' 'unsafe-inline' ${google}style`,
    // Pictures of links stay on the site they come from.
    "img-src": "'self' https: data:",
    "font-src": "'self'",
    "connect-src": `'self' ${google}${development ? " ws:" : ""}`,
    "frame-src": google,
    "worker-src": "'self'",
    "manifest-src": "'self'",
    "object-src": "'none'",
    "base-uri": "'none'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
  })
    .map(([name, value]) => `${name} ${value}`)
    .join("; ");
}

export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Other sites see at most the host: invite codes are in the path.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Google's sign-in opens a window that has to be able to answer.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];
