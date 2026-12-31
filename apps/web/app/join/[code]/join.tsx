"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { LegalLinks } from "@/components/legal-links";
import { PlainPage } from "@/components/plain-page";
import { Problem } from "@/components/problem";
import { ServerProblem } from "@/components/server-problem";
import { SignInButtons } from "@/components/sign-in-buttons";
import { EnterCode, spaceProblem } from "@/components/spaces/space-forms";
import { api, ApiError, isSignedOut } from "@/lib/api";
import { t, type MessageKey } from "@/lib/messages";
import { onOtherTabSession } from "@/lib/session-tabs";
import { acceptInvite, isCode, lookUpInvite, readCode, type InvitePreview } from "@/lib/spaces";

type State =
  | { at: "loading" }
  | { at: "problem" }
  | { at: "invalid" }
  | { at: "wait" }
  | { at: "invite"; preview: InvitePreview; signedIn: boolean };

type Props = {
  code: string;
  googleClientId: string | null;
  siteUrl: string | null;
  testLogin: boolean;
};

async function isSignedIn(): Promise<boolean> {
  try {
    await api.restoreSession();
    return true;
  } catch (err) {
    if (isSignedOut(err)) return false;
    throw err;
  }
}

// The page an invite link opens. The invite is looked up here, in the browser:
// lookups are limited per address, and the web server has only one.
export function Join({ code: typed, googleClientId, siteUrl, testLogin }: Props) {
  const code = readCode(typed);
  const router = useRouter();
  const [state, setState] = useState<State>({ at: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const joining = useRef(false);

  const load = useCallback(async (): Promise<State> => {
    if (!isCode(code)) return { at: "invalid" };
    const preview = await lookUpInvite(code);
    return { at: "invite", preview, signedIn: await isSignedIn() };
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    load()
      .catch(stateAfter)
      .then((next) => {
        if (!cancelled) setState(next ?? { at: "problem" });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, load]);

  // Somebody else signed in: this page must not join as the one before.
  useEffect(() => onOtherTabSession(() => window.location.reload()), []);

  async function join(preview: InvitePreview) {
    if (joining.current) return;
    joining.current = true;
    setBusy(true);
    setProblem(null);
    setState({ at: "invite", preview, signedIn: true });
    try {
      // Somebody who is in it already just goes there.
      const space = await acceptInvite(code);
      router.replace(`/spaces/${space.id}`);
      return;
    } catch (err) {
      const next = stateAfter(err);
      if (next) setState(next);
      else setProblem(spaceProblem(err));
    }
    joining.current = false;
    setBusy(false);
  }

  if (state.at === "loading") return null;
  if (state.at === "problem") {
    return (
      <ServerProblem
        onRetry={() => {
          setState({ at: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (state.at === "wait") return <PlainPage title={t("join.wait")} />;
  if (state.at === "invalid") {
    // The same page for an unknown, expired or replaced code, so it gives nothing away.
    return (
      <PlainPage title={t("join.invalid.title")} body={t("join.invalid.body")}>
        <EnterCode onCode={(next) => router.push(`/join/${next}`)} />
      </PlainPage>
    );
  }

  const { preview, signedIn } = state;
  const people = preview.members === 1 ? t("people.one") : t("people.count", { n: String(preview.members) });
  return (
    <PlainPage
      title={t("join.title", { name: preview.inviter_name, space: preview.space_name })}
      body={
        <>
          <p>{people}</p>
          <p className="mt-3">{t("join.body")}</p>
        </>
      }
    >
      {signedIn ? (
        <Button onClick={() => join(preview)} disabled={busy}>
          {t("join.submit")}
        </Button>
      ) : (
        <SignInButtons googleClientId={googleClientId} testLogin={testLogin} onSignedIn={() => join(preview)} />
      )}
      {problem && <Problem>{t(problem)}</Problem>}
      <LegalLinks siteUrl={siteUrl} />
    </PlainPage>
  );
}

// What to show after an error that is about the invite itself.
function stateAfter(err: unknown): State | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status === 429) return { at: "wait" };
  return err.code === "invalid_invite" ? { at: "invalid" } : null;
}
