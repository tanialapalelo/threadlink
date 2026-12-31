"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PlainPage } from "@/components/plain-page";
import { CreateSpace, EnterCode } from "@/components/spaces/space-forms";
import { useAccount } from "@/lib/account-context";
import { startSpace } from "@/lib/last-space";
import { t } from "@/lib/messages";

// The first step after sign-in: a space of their own, or one they have a code for.
export function Welcome() {
  const router = useRouter();
  const { me } = useAccount();
  const existing = startSpace(me);
  useEffect(() => {
    if (existing) router.replace(`/spaces/${existing}`);
  }, [existing, router]);
  if (existing) return null;

  return (
    <PlainPage title={t("welcome.title")} body={t("welcome.body")}>
      <CreateSpace onCreated={(space) => router.replace(`/spaces/${space.id}`)} />
      <div className="mt-2 border-t border-line pt-6">
        <EnterCode onCode={(code) => router.push(`/join/${code}`)} />
      </div>
    </PlainPage>
  );
}
