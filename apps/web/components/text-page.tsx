import type { ReactNode } from "react";
import { BackLink } from "./links/list-detail";

type Props = { back: string; title: string; children: ReactNode; bottom?: ReactNode };

// A page that is mostly text, with its buttons at the bottom of a phone.
export function TextPage({ back, title, children, bottom }: Props) {
  return (
    <div className="flex min-h-[calc(100dvh-57px-env(safe-area-inset-bottom))] flex-col px-5 pt-3 pb-6 min-[900px]:min-h-0 min-[900px]:max-w-[560px] min-[900px]:px-9 min-[900px]:pt-5">
      <BackLink href={back} />
      <h1 className="mt-3 mb-3 font-serif text-headline font-medium break-words">{title}</h1>
      {children}
      {bottom && <div className="mt-auto flex flex-col gap-2 pt-10">{bottom}</div>}
    </div>
  );
}
