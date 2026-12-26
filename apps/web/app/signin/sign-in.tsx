"use client";

import { useRouter } from "next/navigation";
import { Banner } from "@/components/banner";
import { LegalLinks } from "@/components/legal-links";
import { SignInButtons } from "@/components/sign-in-buttons";
import { t } from "@/lib/messages";

type Props = {
  googleClientId: string | null;
  siteUrl: string | null;
  testLogin: boolean;
  /** Where to go after sign-in, already checked to be a page of this app. */
  next: string;
  signedOut: boolean;
  /** The person just deleted their account. */
  deleted?: boolean;
};

export function SignIn({ googleClientId, siteUrl, testLogin, next, signedOut, deleted = false }: Props) {
  const router = useRouter();

  return (
    <>
      {signedOut && <Banner>{t("signin.ended")}</Banner>}
      {deleted && <Banner>{t("signin.deleted")}</Banner>}
      <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col px-5 pt-12 pb-8">
        <p className="mb-14 font-serif text-[22px] font-medium">{t("app.name")}</p>
        <h1 className="font-serif text-headline font-medium">{t("signin.title")}</h1>
        <p className="mt-2 text-body text-muted">{t("signin.body")}</p>

        <div className="mt-auto flex flex-col gap-3 pt-10">
          <SignInButtons googleClientId={googleClientId} testLogin={testLogin} onSignedIn={() => router.replace(next)} />
          <LegalLinks siteUrl={siteUrl} />
        </div>
      </main>
    </>
  );
}
