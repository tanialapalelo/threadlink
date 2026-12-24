import { signInSettings } from "@/lib/settings";
import { SignIn } from "./sign-in";

// Read on every request, not when the app is built: each server has its own settings.
export const dynamic = "force-dynamic";

export default function SignInPage() {
  const { googleClientId, siteUrl, testLogin } = signInSettings();
  return <SignIn googleClientId={googleClientId} siteUrl={siteUrl} testLogin={testLogin} />;
}
