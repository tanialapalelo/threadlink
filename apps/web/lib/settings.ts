// Settings the web server reads when a page is requested, not when the app is
// built, so one image works on every server.

export type SignInSettings = {
  /** Google sign-in is off without it. */
  googleClientId: string | null;
  /** The landing site with the privacy page and the terms. */
  siteUrl: string | null;
  /** Shows the test sign-in field. The API refuses it in production. */
  testLogin: boolean;
};

export function signInSettings(env: NodeJS.ProcessEnv = process.env): SignInSettings {
  return {
    googleClientId: env.GOOGLE_CLIENT_ID?.trim() || null,
    siteUrl: webAddress(env.SITE_URL),
    testLogin: env.TEST_LOGIN === "true",
  };
}

function webAddress(value: string | undefined): string | null {
  return parse(value)?.origin ?? null;
}

function parse(value: string | undefined): URL | null {
  const url = value ? URL.parse(value) : null;
  return url && ["https:", "http:"].includes(url.protocol) ? url : null;
}

/** The iPhone Shortcut for sharing. The help page explains another way without it. */
export function shortcutUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  return parse(env.SHORTCUT_URL)?.href ?? null;
}
