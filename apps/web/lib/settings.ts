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
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}
