import { Suspense } from "react";
import { SearchAll } from "./search-all";

export default function SearchPage() {
  return (
    <Suspense>
      <SearchAll />
    </Suspense>
  );
}
