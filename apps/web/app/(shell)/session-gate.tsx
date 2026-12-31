"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { api, isSignedOut } from "@/lib/api";
import { forgetDevice } from "@/lib/push";
import { signInAddress } from "@/lib/return-to";
import { onOtherTabSession } from "@/lib/session-tabs";

// The page the person is on, so sign-in can bring them back to it.
function currentPage(): string {
  return window.location.pathname + window.location.search;
}

type Props = {
  children: ReactNode;
  /** What is around the page while there is nothing to show yet. */
  frame?: ComponentType<{ children: ReactNode }>;
};

// Shows the signed-in pages only with a session. The access token lives in
// memory, so after a reload the session is refreshed from the cookie first.
export function SessionGate({ children, frame: Frame = Fragment }: Props) {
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
  return (
    <Frame>
      {state === "problem" ? (
        <ServerProblem
          onRetry={() => {
            setState("loading");
            setAttempt((n) => n + 1);
          }}
        />
      ) : (
        <Loading />
      )}
    </Frame>
  );
}
