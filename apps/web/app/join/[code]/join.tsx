"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/button";
import { LegalLinks } from "@/components/legal-links";
import { ServerProblem } from "@/components/server-problem";
import { SignInButtons } from "@/components/sign-in-buttons";
import { TextField } from "@/components/text-field";
import { api, ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { acceptInvite, otherName, getMe, getSpace, isCode, lookUpInvite, type InvitePreview } from "@/lib/spaces";

type State =
  | { at: "loading" }
  | { at: "problem" }
  | { at: "invalid" }
  | { at: "wait" }
  | { at: "invite"; preview: InvitePreview; signedIn: boolean }
  /** `other` is null when they are alone in a space that has links. */
  | { at: "taken"; inviter: string; other: string | null };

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

// The space the person is in now, if any.
async function ownSpace() {
  const { space_id } = await getMe();
  return space_id ? getSpace(space_id) : null;
}

// The page an invite link opens. The invite is looked up here, in the browser:
// lookups are limited per address, and the web server has only one.
export function Join({ code: typed, googleClientId, siteUrl, testLogin }: Props) {
  const code = typed.toUpperCase();
  const router = useRouter();
  const [state, setState] = useState<State>({ at: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const joining = useRef(false);

  const load = useCallback(async (): Promise<State | "feed"> => {
    if (!isCode(code)) return { at: "invalid" };
    const preview = await lookUpInvite(code);
    if (!(await isSignedIn())) return { at: "invite", preview, signedIn: false };
    const space = await ownSpace();
    if (space?.invite?.code === code) return "feed";
    const other = space && otherName(space);
    if (other) return { at: "taken", inviter: preview.inviter_name, other };
    return { at: "invite", preview, signedIn: true };
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (next) => {
        if (cancelled) return;
        if (next === "feed") router.replace("/feed");
        else setState(next);
      },
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 429) setState({ at: "wait" });
        else if (err instanceof ApiError && err.code === "invalid_invite") setState({ at: "invalid" });
        else setState({ at: "problem" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, load, router]);

  async function join(preview: InvitePreview) {
    if (joining.current) return;
    joining.current = true;
    setBusy(true);
    setFailed(false);
    setState({ at: "invite", preview, signedIn: true });
    try {
      await acceptInvite(code);
      router.replace("/feed");
      return;
    } catch (err) {
      if (err instanceof ApiError && err.code === "invalid_invite") setState({ at: "invalid" });
      else if (err instanceof ApiError && err.status === 429) setState({ at: "wait" });
      else if (err instanceof ApiError && err.code === "already_in_space") {
        const space = await ownSpace().catch(() => null);
        setState({ at: "taken", inviter: preview.inviter_name, other: space && otherName(space) });
      } else setFailed(true);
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
  if (state.at === "wait") return <Page title={t("join.wait")} />;
  if (state.at === "invalid") return <Invalid />;
  if (state.at === "taken") {
    return (
      <Page
        title={state.other ? t("join.taken.title", { name: state.other }) : t("join.links.title")}
        bottom={
          <>
            <Link
              href="/feed"
              className="inline-flex min-h-11 items-center justify-center rounded-input bg-ink px-4 font-medium text-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {t("join.taken.go")}
            </Link>
            <Link
              href="/space/leave"
              className="inline-flex min-h-11 items-center justify-center rounded-input border border-line px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {t("join.taken.how")}
            </Link>
          </>
        }
      >
        <p className="mt-2.5 text-muted">
          {state.other
            ? t("join.taken.body", { name: state.other, inviter: state.inviter })
            : t("join.links.body", { inviter: state.inviter })}
        </p>
      </Page>
    );
  }

  const { preview, signedIn } = state;
  return (
    <Page
      title={t("join.title", { name: preview.inviter_name })}
      bottom={
        <>
          {signedIn ? (
            <>
              <Button onClick={() => join(preview)} disabled={busy}>
                {t("join.submit")}
              </Button>
              {failed && <p role="alert">{t("error.retry")}</p>}
            </>
          ) : (
            <SignInButtons googleClientId={googleClientId} testLogin={testLogin} onSignedIn={() => join(preview)} />
          )}
          <LegalLinks siteUrl={siteUrl} />
        </>
      }
    >
      {preview.space_name && <p className="mt-2.5 truncate">{t("join.space", { name: preview.space_name })}</p>}
      <p className="mt-2.5 text-muted">{t("join.body")}</p>
    </Page>
  );
}

function Page({ title, children, bottom }: { title: string; children?: ReactNode; bottom?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col px-5 pt-12 pb-8">
      <p className="mb-14 font-serif text-[22px] font-medium">{t("app.name")}</p>
      <h1 className="font-serif text-headline font-medium break-words">{title}</h1>
      {children}
      {bottom && <div className="mt-auto flex flex-col gap-3 pt-10">{bottom}</div>}
    </main>
  );
}

// The same page for an unknown, expired, replaced or used code, so it gives
// nothing away.
function Invalid() {
  const router = useRouter();
  const [code, setCode] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = code.replace(/\s/g, "").toUpperCase();
    if (clean) router.push(`/join/${encodeURIComponent(clean)}`);
  }

  return (
    <Page title={t("join.invalid.title")}>
      <p className="mt-2.5 text-muted">{t("join.invalid.body")}</p>
      <form onSubmit={submit} className="mt-6 flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label={t("join.invalid.label")}
            placeholder={t("join.invalid.placeholder")}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            className="w-full"
          />
        </div>
        <Button type="submit" variant="secondary">
          {t("join.submit")}
        </Button>
      </form>
    </Page>
  );
}
