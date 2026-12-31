import { t } from "@/lib/messages";

// The privacy page and the terms live on the landing site.
export function LegalLinks({ siteUrl }: { siteUrl: string | null }) {
  if (!siteUrl) return null;
  return (
    <p className="flex gap-4 text-caption text-muted">
      <a href={`${siteUrl}/privacy`} className="underline underline-offset-2 hover:text-ink">
        {t("signin.privacy")}
      </a>
      <a href={`${siteUrl}/terms`} className="underline underline-offset-2 hover:text-ink">
        {t("signin.terms")}
      </a>
    </p>
  );
}
