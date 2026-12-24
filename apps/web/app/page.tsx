"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api, ApiError } from "@/lib/api";

// Shows nothing itself: sends the person to the feed, or to sign-in without a session.
export default function Home() {
  const router = useRouter();

  useEffect(() => {
    api.restoreSession().then(
      () => router.replace("/feed"),
      (err: unknown) => {
        // Any other failure says nothing about the session; the feed shows the problem.
        router.replace(err instanceof ApiError && err.kind === "signed_out" ? "/signin" : "/feed");
      },
    );
  }, [router]);

  return null;
}
