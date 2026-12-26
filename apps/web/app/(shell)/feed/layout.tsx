import { Suspense } from "react";
import { ListDetail } from "@/components/links/list-detail";
import { Feed } from "./feed";

export default function FeedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // What the feed shows is in the address, which is only known in the browser.
    <Suspense>
      <ListDetail list={<Feed />}>{children}</ListDetail>
    </Suspense>
  );
}
