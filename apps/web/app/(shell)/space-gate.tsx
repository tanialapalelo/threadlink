"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { isSignedOut } from "@/lib/api";
import { getMe } from "@/lib/spaces";

// Shows the pages of a space only to a person who has one; anyone else starts
// with the first-run steps. Goes inside SessionGate, which handles sign-in.
export function SpaceGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "ready" | "problem">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getMe().then(
      (me) => {
        if (cancelled) return;
        if (me.space_id) setState("ready");
        else router.replace("/welcome");
      },
      (err: unknown) => {
        if (!cancelled && !isSignedOut(err)) setState("problem");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, router]);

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
