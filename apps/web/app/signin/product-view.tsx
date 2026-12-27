import { MessageSquare } from "lucide-react";
import type { ReactNode } from "react";
import { t, type MessageKey } from "@/lib/messages";

// What the app looks like with a few links in it. Only a picture: the text
// beside it says the same, so it is hidden from screen readers.

type Item = {
  title: MessageKey;
  site: string;
  note: MessageKey;
  who: MessageKey;
  colour: string;
  replies: number;
  art: ReactNode;
};

const items: Item[] = [
  { title: "view.1.title", site: "airbnb.com", note: "view.1.note", who: "view.maya", colour: "bg-person-1", replies: 3, art: <Cabin /> },
  { title: "view.2.title", site: "youtube.com", note: "view.2.note", who: "view.ardi", colour: "bg-person-2", replies: 1, art: <Pan /> },
  { title: "view.3.title", site: "alltrails.com", note: "view.3.note", who: "view.sari", colour: "bg-person-3", replies: 0, art: <Trail /> },
  { title: "view.4.title", site: "medium.com", note: "view.4.note", who: "view.ardi", colour: "bg-person-2", replies: 2, art: <Pages /> },
];

export function ProductView() {
  return (
    <div aria-hidden className="flex h-full items-center pl-12 wide:pl-20">
      <div className="w-[680px] shrink-0 wide:w-[780px] overflow-hidden rounded-l-sheet bg-bg shadow-2xl shadow-scrim">
        <div className="flex h-16 items-center gap-4 border-b border-line px-6">
          <span className="text-title font-semibold">{t("view.space")}</span>
          <span className="flex">
            {(["view.maya", "view.ardi", "view.sari"] as const).map((name, i) => (
              <Face key={name} name={t(name)} colour={["bg-person-1", "bg-person-2", "bg-person-3"][i]} />
            ))}
          </span>
        </div>
        <div className="flex gap-1 px-5 py-3 text-muted">
          <span className="rounded-control bg-accent-soft px-3 py-1.5 font-medium text-accent-ink">{t("filter.all")}</span>
          <span className="px-3 py-1.5">{t("filter.unread.count", { n: "2" })}</span>
          <span className="px-3 py-1.5">{t("types.video")}</span>
          <span className="px-3 py-1.5">{t("types.article")}</span>
        </div>
        <div className="grid grid-cols-2 gap-5 px-6 pb-7">
          {items.map((item) => (
            <div key={item.title} className="overflow-hidden rounded-card border border-line">
              <div className="aspect-video">{item.art}</div>
              <div className="px-4 pt-3 pb-3.5">
                <p className="truncate text-card font-medium">{t(item.title)}</p>
                <p className="text-caption text-muted">{item.site}</p>
                <div className="mt-2.5 flex gap-2.5">
                  <Face name={t(item.who)} colour={item.colour} />
                  <p className="line-clamp-2 min-h-10 pt-0.5">{t(item.note)}</p>
                </div>
                {item.replies > 0 && (
                  <p className="mt-2 flex items-center justify-end gap-1 text-caption text-muted">
                    <MessageSquare strokeWidth={1.6} size={15} />
                    {item.replies}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Face({ name, colour }: { name: string; colour: string }) {
  return (
    <span
      className={`-ml-[3px] grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-bg ring-2 ring-bg first:ml-0 ${colour}`}
    >
      {name[0]}
    </span>
  );
}

function Picture({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className="size-full">
      {children}
    </svg>
  );
}

function Cabin() {
  return (
    <Picture>
      <path fill="#c9dbe6" d="M0 0h320v180H0z" />
      <path fill="#a9c2d1" d="m0 112 62-52 48 38 56-62 70 66 40-30 44 36v72H0z" />
      <path fill="#56776a" d="M0 128c50-16 104-12 160-4s110 6 160-8v64H0z" />
      <path fill="#2f4a40" d="m28 150 16-52 16 52zm34 6 13-40 13 40zm196-4 17-58 17 58zm-30 6 11-36 11 36z" />
      <path fill="#7a4a2e" d="M122 104h82v48h-82z" />
      <path fill="#43291b" d="m112 108 51-42 51 42z" />
      <path fill="#f6cf7a" d="M134 116h20v18h-20zm40 0h18v36h-18z" />
      <path fill="#3d5a4d" d="M0 152c90-8 210-8 320 0v28H0z" />
    </Picture>
  );
}

function Pan() {
  return (
    <Picture>
      <path fill="#e9dccb" d="M0 0h320v180H0z" />
      <path fill="#dccab3" d="M0 60h320v3H0zm0 62h320v3H0z" />
      <path fill="#2b2f36" d="M214 78h96a9 9 0 0 1 0 22h-96z" />
      <circle cx="150" cy="90" r="76" fill="#23272d" />
      <circle cx="150" cy="90" r="64" fill="#3a3f47" />
      <path fill="#d9652f" d="M96 92a54 50 0 0 1 108-6 54 50 0 0 1-108 6z" />
      <path fill="#fff6e6" d="M118 80c4-16 30-18 38-4s-2 28-18 28-24-10-20-24zm44 26c4-10 22-10 26 0s-6 20-16 18-12-8-10-18z" />
      <circle cx="138" cy="86" r="9" fill="#f3b11f" />
      <circle cx="175" cy="110" r="6" fill="#f3b11f" />
      <path fill="#4c7d3c" d="m112 112 12 4-10 8zm58-52 12 2-6 9zm20 24 10 6-10 5z" />
    </Picture>
  );
}

function Trail() {
  return (
    <Picture>
      <path fill="#f1d9b8" d="M0 0h320v180H0z" />
      <circle cx="236" cy="52" r="20" fill="#fdf3df" />
      <path fill="#c79a78" d="m0 108 76-70 58 54 40-34 146 74v48H0z" />
      <path fill="#8d6a58" d="m0 136 98-52 72 40 66-28 84 44v40H0z" />
      <path fill="#4f5b49" d="M0 152c70-26 150-20 320 6v22H0z" />
      <path fill="none" stroke="#fdf3df" strokeWidth="4" strokeDasharray="9 8" d="M40 180c40-20 96-8 118-28s-26-24-2-42 44-8 60-22" />
    </Picture>
  );
}

function Pages() {
  return (
    <Picture>
      <path fill="#d5dbea" d="M0 0h320v180H0z" />
      <path fill="#aeb9d4" d="M0 130h320v50H0z" />
      <path fill="#f9fafc" d="M66 48c36-12 68-8 94 8v92c-26-16-58-20-94-8zm188 0c-36-12-68-8-94 8v92c26-16 58-20 94-8z" />
      <path stroke="#9aa6bf" strokeWidth="3" d="M80 66c22-6 44-4 64 4M80 82c22-6 44-4 64 4M80 98c22-6 44-4 64 4m32-32c20-8 42-10 64-4m-64 20c20-8 42-10 64-4m-64 20c20-8 42-10 64-4" fill="none" />
      <path fill="#cf4a3c" d="M206 36h14v44l-7-7-7 7z" />
    </Picture>
  );
}
