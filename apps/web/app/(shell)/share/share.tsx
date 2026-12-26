"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sendTitle } from "@/components/links/add-link";
import { LinkForm } from "@/components/links/link-form";
import { askAboutNotifications } from "@/components/notifications/ask";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { firstAddress } from "@/lib/web-address";
import { ClosedBanner } from "../feed/banners";

// Where a link shared from another app arrives.
export function Share({ texts }: { texts: (string | null)[] }) {
  const router = useRouter();
  const { space } = useSpace();
  const address = firstAddress(texts);
  const shared = texts.some(Boolean);
  if (space.closed) return <ClosedBanner />;

  return (
    <div className="px-5 pt-5 pb-8 min-[900px]:w-full min-[900px]:max-w-[560px]">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h1 className="truncate font-serif text-[22px] leading-tight font-medium">{sendTitle(otherName(space))}</h1>
        <Link
          href="/feed"
          aria-label={t("space.cancel")}
          className="-mr-3 grid size-11 shrink-0 place-items-center rounded-input focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
        >
          <X aria-hidden strokeWidth={1.5} size={22} />
        </Link>
      </div>
      {shared && !address && (
        <p role="status" className="mb-3">
          {t("share.nothing")}
        </p>
      )}
      <LinkForm
        initialUrl={address ?? ""}
        onSent={() => {
          router.replace("/feed");
          askAboutNotifications();
        }}
      />
    </div>
  );
}
