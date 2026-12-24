// Loads Google Identity Services, which draws Google's own sign-in button and
// hands back an ID token. There is no redirect and no client secret.

export const googleScriptURL = "https://accounts.google.com/gsi/client";

export type GoogleIdentity = {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

/** Resolves once Google's script is ready, and rejects if it can't be loaded. */
export function loadGoogleIdentity(): Promise<GoogleIdentity> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);

  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>(`script[src="${googleScriptURL}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = googleScriptURL;
      script.async = true;
      document.head.appendChild(script);
    }
    const loading = script;
    loading.addEventListener("load", () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error("Google Identity Services loaded without google.accounts.id"));
    });
    loading.addEventListener("error", () => {
      // Removed, so the next attempt adds a fresh script instead of waiting on this one.
      loading.remove();
      reject(new Error("Google Identity Services did not load"));
    });
  });
}
