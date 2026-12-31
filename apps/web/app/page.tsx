"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api, isSignedOut } from "@/lib/api";
import { startSpace } from "@/lib/last-space";
import { getMe } from "@/lib/spaces";

// Which page the app starts with for whoever is signed in.
async function startPage(): Promise<string> {
  try {
    await api.restoreSession();
    const space = startSpace(await getMe());
    return space ? `/spaces/${space}` : "/welcome";
  } catch (err) {
    // Any other failure says nothing about the session; the next page shows the problem.
    return isSignedOut(err) ? "/signin" : "/spaces";
  }
}

// Shows nothing itself.
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    let cancelled = false;
    void startPage().then((page) => {
      if (!cancelled) router.replace(page);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
