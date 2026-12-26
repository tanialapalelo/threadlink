"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { InviteActions } from "@/components/invite-actions";
import { ServerProblem } from "@/components/server-problem";
import { TextField } from "@/components/text-field";
import { ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { createSpace, formatCode, getMe, joinLink, type Space } from "@/lib/spaces";

type Step = { at: "loading" } | { at: "problem" } | { at: "name" } | { at: "invite"; space: Space };

// The first run after sign-in: name the space, then invite the other person.
export function Welcome() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getMe().then(
      (me) => {
        if (cancelled) return;
        if (me.space_id) router.replace("/feed");
        else setStep({ at: "name" });
      },
      (err: unknown) => {
        if (!cancelled && !isSignedOut(err)) setStep({ at: "problem" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, router]);

  if (step.at === "loading") return null;
  if (step.at === "problem") {
    return (
      <ServerProblem
        onRetry={() => {
          setStep({ at: "loading" });
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col px-5 pt-12 pb-8">
      {step.at === "name" ? (
        <NameStep onCreated={(space) => setStep({ at: "invite", space })} />
      ) : (
        <InviteStep space={step.space} onDone={() => router.replace("/feed")} />
      )}
    </main>
  );
}

type HeadingProps = { step: string; title: string; body: string; takeFocus?: boolean };

// `takeFocus` is for a step that replaced another: the button that had it is gone.
function Heading({ step, title, body, takeFocus = false }: HeadingProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takeFocus) heading.current?.focus();
  }, [takeFocus]);
  return (
    <>
      <p className="mb-3.5 text-caption text-muted">{step}</p>
      <h1 ref={heading} tabIndex={-1} className="font-serif text-headline font-medium outline-none">
        {title}
      </h1>
      <p className="mt-2 text-body text-muted">{body}</p>
    </>
  );
}

function NameStep({ onCreated }: { onCreated: (space: Space) => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // A second tap can arrive before the button is disabled.
  const sending = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      onCreated(await createSpace(name));
    } catch (err) {
      // Made or joined somewhere else in the meantime.
      if (err instanceof ApiError && err.code === "already_in_space") {
        router.replace("/feed");
        return;
      }
      sending.current = false;
      setBusy(false);
      setFailed(true);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col">
      <Heading step={t("welcome.name.step")} title={t("welcome.name.title")} body={t("welcome.name.body")} />
      <div className="mt-6">
        <TextField
          label={t("welcome.name.label")}
          placeholder={t("welcome.name.placeholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="off"
        />
      </div>
      <div className="mt-auto flex flex-col gap-3 pt-10">
        <Button type="submit" disabled={busy}>
          {t("welcome.continue")}
        </Button>
        {failed && <p role="alert">{t("error.retry")}</p>}
      </div>
    </form>
  );
}

function InviteStep({ space, onDone }: { space: Space; onDone: () => void }) {
  const code = space.invite?.code;
  return (
    <>
      <Heading
        step={t("welcome.invite.step")}
        title={t("welcome.invite.title")}
        body={t("welcome.invite.body")}
        takeFocus
      />
      {code && (
        <div className="mt-4 rounded-input border border-line bg-surface p-[18px]">
          <p className="text-caption break-all text-muted">{joinLink(code)}</p>
          <p className="mt-3 text-caption text-muted">{t("welcome.invite.code")}</p>
          <p className="mt-1 font-serif text-[32px] leading-tight font-medium tracking-[0.08em]">{formatCode(code)}</p>
        </div>
      )}
      <div className="mt-auto flex flex-col gap-2 pt-10">
        {code && <InviteActions code={code} />}
        <Button variant="secondary" onClick={onDone}>
          {t("welcome.continue")}
        </Button>
      </div>
    </>
  );
}
