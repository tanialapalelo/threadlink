import { t } from "@/lib/messages";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 text-[16px] leading-6 font-semibold ${className}`}>
      <svg viewBox="0 0 24 24" aria-hidden className="size-[22px] fill-none stroke-current stroke-[2.4]" strokeLinecap="round">
        <path d="M10 7H8a5 5 0 0 0 0 10h2M14 7h2a5 5 0 0 1 0 10h-2M8.5 12h7" />
      </svg>
      {t("app.name")}
    </span>
  );
}
