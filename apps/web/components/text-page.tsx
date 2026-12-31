import type { ReactNode } from "react";
import { Page } from "./shell/page";

type Props = { back: string; title: string; children: ReactNode; bottom?: ReactNode; problem?: ReactNode };

// A page that is mostly text, with its buttons under it.
export function TextPage({ back, title, children, bottom, problem }: Props) {
  return (
    <Page title={title} back={back}>
      <div className="max-w-[560px] text-[15px] leading-6">
        {children}
        {bottom && <div className="mt-8 flex flex-col gap-2 desk:flex-row">{bottom}</div>}
        {problem && <div className="mt-3">{problem}</div>}
      </div>
    </Page>
  );
}
