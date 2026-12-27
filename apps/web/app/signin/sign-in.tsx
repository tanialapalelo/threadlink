"use client";

import { useRouter } from "next/navigation";
import { Banner } from "@/components/banner";
import { LegalLinks } from "@/components/legal-links";
import { Logo } from "@/components/logo";
import { SignInButtons } from "@/components/sign-in-buttons";
import { t } from "@/lib/messages";
import { ProductView } from "./product-view";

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
    <div className="flex min-h-dvh flex-col">
      {signedOut && <Banner>{t("signin.ended")}</Banner>}
      {deleted && <Banner>{t("signin.deleted")}</Banner>}
      <div className="grid flex-1 desk:grid-cols-[minmax(420px,1fr)_minmax(0,1.25fr)]">
        <main className="flex flex-col px-5 py-6 desk:px-12 desk:py-10">
          <Logo className="text-ink" />
          <div className="my-auto w-full max-w-[420px] py-12 desk:mx-auto">
            <h1 className="text-[32px] leading-[38px] font-semibold tracking-[-0.02em] text-balance desk:text-hero">
              {t("signin.title")}
            </h1>
            <p className="mt-4 text-[16px] leading-[26px] text-muted">{t("signin.body")}</p>
            <div className="mt-8 flex flex-col gap-4">
              <SignInButtons
                googleClientId={googleClientId}
                testLogin={testLogin}
                onSignedIn={() => router.replace(next)}
              />
            </div>
          </div>
          <LegalLinks siteUrl={siteUrl} />
        </main>
        <div className="hidden overflow-hidden bg-side desk:block">
          <ProductView />
        </div>
      </div>
    </div>
  );
}
