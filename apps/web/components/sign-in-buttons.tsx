"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";
import { loadGoogleIdentity } from "@/lib/google";
import { t, type MessageKey } from "@/lib/messages";
import { Button } from "./button";
import { TextField } from "./text-field";

type Props = {
  googleClientId: string | null;
  testLogin: boolean;
  onSignedIn: () => void;
};

// Google's button, and the name field for test sign-in where that is on.
export function SignInButtons({ googleClientId, testLogin, onSignedIn }: Props) {
  const googleButton = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  // Google keeps the callback it was first given, so it reads the latest from here.
  const signedIn = useRef(onSignedIn);
  useEffect(() => {
    signedIn.current = onSignedIn;
  });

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
              () => signedIn.current(),
              (err: unknown) =>
                setProblem(err instanceof ApiError && err.code === "not_invited" ? "signin.not-invited" : "signin.failed"),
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
  }, [googleClientId]);

  async function signInForTest(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await api.testSignIn(name);
      signedIn.current();
    } catch {
      setProblem("signin.failed");
      setBusy(false);
    }
  }

  return (
    <>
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
    </>
  );
}
