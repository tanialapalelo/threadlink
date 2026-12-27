import { Suspense } from "react";
import { SpaceHome } from "./space-home";

export default function SpaceHomeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // What the list shows is in the address, which is only known in the browser.
    <Suspense>
      <SpaceHome>{children}</SpaceHome>
    </Suspense>
  );
}
