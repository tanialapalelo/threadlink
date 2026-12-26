import { returnTo } from "@/lib/return-to";
import { signInSettings } from "@/lib/settings";
import { SignIn } from "./sign-in";

// Read on every request, not when the app is built: each server has its own settings.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function SignInPage({ searchParams }: Props) {
  const { next, ended, deleted } = await searchParams;
  const { googleClientId, siteUrl, testLogin } = signInSettings();
  return (
    <SignIn
      googleClientId={googleClientId}
      siteUrl={siteUrl}
      testLogin={testLogin}
      next={returnTo(next)}
      signedOut={ended === "1"}
      deleted={deleted === "1"}
    />
  );
}
