import { shortcutUrl } from "@/lib/settings";
import { SharingHelp } from "./sharing-help";

// Read on every request, not when the app is built: each server has its own settings.
export const dynamic = "force-dynamic";

export default function SharingHelpPage() {
  return <SharingHelp shortcutUrl={shortcutUrl()} />;
}
