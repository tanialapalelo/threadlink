import { signInSettings } from "@/lib/settings";
import { Join } from "./join";

// Read on every request, not when the app is built: each server has its own settings.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export default async function JoinPage({ params }: Props) {
  const { code } = await params;
  const { googleClientId, siteUrl, testLogin } = signInSettings();
  // The key starts the page afresh when another code is typed on it.
  return <Join key={code} code={code} googleClientId={googleClientId} siteUrl={siteUrl} testLogin={testLogin} />;
}
