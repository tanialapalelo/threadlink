import { Suspense } from "react";
import { ListDetail } from "@/components/links/list-detail";
import { Saved } from "./saved";

export default function SavedLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense>
      <ListDetail list={<Saved />}>{children}</ListDetail>
    </Suspense>
  );
}
