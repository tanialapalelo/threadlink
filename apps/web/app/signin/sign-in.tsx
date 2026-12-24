"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banner } from "@/components/banner";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { api } from "@/lib/api";
import { loadGoogleIdentity } from "@/lib/google";
import { t, type MessageKey } from "@/lib/messages";

type Props = {
  googleClientId: string | null;
  siteUrl: string | null;
  testLogin: boolean;
  /** Where to go after sign-in, already checked to be a page of this app. */
  next: string;
  signedOut: boolean;
};

export function SignIn({ googleClientId, siteUrl, testLogin, next, signedOut }: Props) {
  const router = useRouter();
  const googleButton = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!googleClientId) return;
    let cancelled = false;
    loadGoogleIdentity().then(
      (google) => {
        if (cancelled || !googleButton.current) return;
        google.initialize({
          client_id: googleClientId,
          callback: ({ credential }) => {
            setProblem(null);
            api.signInWithGoogle(credential).then(
              () => router.replace(next),
              () => setProblem("signin.failed"),
            );
          },
        });
        google.renderButton(googleButton.current, {
          theme: "filled_black",
          text: "continue_with",
          size: "large",
          shape: "rectangular",
          width: Math.min(googleButton.current.clientWidth || 400, 400),
        });
      },
      () => {
        if (!cancelled) setProblem("signin.google.unavailable");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [googleClientId, next, router]);

  async function signInForTest(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await api.testSignIn(name);
      router.replace(next);
    } catch {
      setProblem("signin.failed");
      setBusy(false);
    }
  }

  return (
    <>
      {signedOut && <Banner>{t("signin.ended")}</Banner>}
      <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col px-5 pt-12 pb-8">
        <p className="mb-14 font-serif text-[22px] font-medium">{t("app.name")}</p>
        <h1 className="font-serif text-headline font-medium">{t("signin.title")}</h1>
        <p className="mt-2 text-body text-muted">{t("signin.body")}</p>

        <div className="mt-auto flex flex-col gap-3 pt-10">
          {googleClientId ? (
            <div ref={googleButton} className="min-h-11" />
          ) : (
            <p className="text-body text-muted">{t("signin.google.off")}</p>
          )}

          {testLogin && (
            <form onSubmit={signInForTest} className="flex flex-col gap-3">
              <TextField
                label={t("signin.test.label")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                required
              />
              <Button type="submit" variant="secondary" disabled={busy}>
                {t("signin.test.submit")}
              </Button>
            </form>
          )}

          {problem && (
            <p role="alert" className="text-body">
              {t(problem)}
            </p>
          )}

          {siteUrl && (
            <p className="flex gap-4 text-caption text-muted">
              <a href={`${siteUrl}/privacy`} className="underline focus-visible:outline-2 focus-visible:outline-ink">
                {t("signin.privacy")}
              </a>
              <a href={`${siteUrl}/terms`} className="underline focus-visible:outline-2 focus-visible:outline-ink">
                {t("signin.terms")}
              </a>
            </p>
          )}
        </div>
      </main>
    </>
  );
}
