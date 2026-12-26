"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { isSignedOut } from "@/lib/api";
import { SpaceProvider } from "@/lib/space-context";
import { getMe, getSpace, type Person, type Space } from "@/lib/spaces";

// Shows the pages of a space only to a person who has one; anyone else starts
// with the first-run steps. Goes inside SessionGate, which handles sign-in.
export function SpaceGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "problem" | { me: Person; space: Space }>("loading");
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => {
    setState("loading");
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const me = await getMe();
      const space = me.space_id ? await getSpace(me.space_id) : null;
      if (cancelled) return;
      if (space) setState({ me, space });
      else router.replace("/welcome");
    }
    load().catch((err: unknown) => {
      if (!cancelled && !isSignedOut(err)) setState("problem");
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, router]);

  if (state === "problem") return <ServerProblem onRetry={reload} />;
  if (state === "loading") return <LoadingFeed />;
  return (
    <SpaceProvider key={attempt} me={state.me} initial={state.space} onGone={reload}>
      {children}
    </SpaceProvider>
  );
}
