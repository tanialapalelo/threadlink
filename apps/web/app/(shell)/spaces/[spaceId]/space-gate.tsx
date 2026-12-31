"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/button";
import { Empty } from "@/components/empty";
import { Loading } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { useAccount } from "@/lib/account-context";
import { ApiError, isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { SpaceProvider } from "@/lib/space-context";
import { getSpace, type Space } from "@/lib/spaces";

// Reads the space of the address. One the person is not in looks the same as
// one that does not exist.
export function SpaceGate({ id, children }: { id: string; children: ReactNode }) {
  const { refresh } = useAccount();
  const [state, setState] = useState<"loading" | "problem" | "gone" | Space>("loading");
  const [attempt, setAttempt] = useState(0);

  const gone = useCallback(() => {
    setState("gone");
    refresh();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    getSpace(id).then(
      (space) => {
        if (!cancelled) setState(space);
      },
      (err: unknown) => {
        if (cancelled || isSignedOut(err)) return;
        if (err instanceof ApiError && err.status === 404) gone();
        else setState("problem");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, attempt, gone]);

  if (state === "loading") return <Loading />;
  if (state === "problem") {
    return (
      <ServerProblem
        onRetry={() => {
          setState("loading");
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (state === "gone") {
    return (
      <Empty title={t("space.gone")}>
        <p className="mt-1 mb-5">{t("space.gone.body")}</p>
        <ButtonLink href="/spaces">{t("space.gone.go")}</ButtonLink>
      </Empty>
    );
  }
  return (
    <SpaceProvider initial={state} onGone={gone}>
      {children}
    </SpaceProvider>
  );
}
