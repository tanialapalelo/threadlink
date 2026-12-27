"use client";

import { Fragment, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { AccountProvider } from "@/lib/account-context";
import { isSignedOut } from "@/lib/api";
import { getMe, type Person } from "@/lib/spaces";

type Props = {
  children: ReactNode;
  /** What is around the page while there is nothing to show yet. */
  frame?: ComponentType<{ children: ReactNode }>;
};

// Reads who is signed in, with their spaces. Goes inside SessionGate.
export function AccountGate({ children, frame: Frame = Fragment }: Props) {
  const [state, setState] = useState<"loading" | "problem" | Person>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getMe().then(
      (me) => {
        if (!cancelled) setState(me);
      },
      (err: unknown) => {
        if (!cancelled && !isSignedOut(err)) setState("problem");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (state === "loading") {
    return (
      <Frame>
        <Loading />
      </Frame>
    );
  }
  if (state === "problem") {
    return (
      <Frame>
        <ServerProblem
          onRetry={() => {
            setState("loading");
            setAttempt((n) => n + 1);
          }}
        />
      </Frame>
    );
  }
  return <AccountProvider initial={state}>{children}</AccountProvider>;
}
