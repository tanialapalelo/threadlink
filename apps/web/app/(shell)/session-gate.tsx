"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { api, isSignedOut } from "@/lib/api";
import { forgetDevice } from "@/lib/push";
import { signInAddress } from "@/lib/return-to";
import { onOtherTabSession } from "@/lib/session-tabs";

// The page the person is on, so sign-in can bring them back to it.
function currentPage(): string {
  return window.location.pathname + window.location.search;
}

// Shows the signed-in pages only with a session. The access token lives in
// memory, so after a reload the session is refreshed from the cookie first.
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "ready" | "problem">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.restoreSession().then(
      () => {
        if (!cancelled) setState("ready");
      },
      (err: unknown) => {
        if (cancelled) return;
        if (isSignedOut(err)) {
          void forgetDevice();
          router.replace(signInAddress(currentPage()));
        } else {
          // The API is down or unreachable: that says nothing about the session.
          setState("problem");
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, router]);

  useEffect(
    () =>
      api.onSignedOut(() => {
        void forgetDevice();
        router.replace(signInAddress(currentPage(), { ended: true }));
      }),
    [router],
  );
  useEffect(() => onOtherTabSession(() => window.location.reload()), []);

  if (state === "ready") return children;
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
  return <LoadingFeed />;
}
