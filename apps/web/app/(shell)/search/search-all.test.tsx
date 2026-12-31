import { screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { aLink, aPage, json, renderPage, spaceApi, together } from "@/test-helpers";
import { SearchAll } from "./search-all";

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => "/search",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("q=kyoto"),
}));
afterEach(() => vi.unstubAllGlobals());

test("looks in every space, and says which one a link is from", async () => {
  spaceApi(together, { "GET /links?q=kyoto&count=true": () => json(200, aPage([aLink()], { total: 1 })) });
  renderPage(<SearchAll />);
  expect(await screen.findByRole("link", { name: "Kyoto by train" })).toHaveAttribute("href", "/spaces/s1/links/l1");
  expect(screen.getByRole("listitem")).toHaveTextContent("youtube.com · Weekend plans");
  expect(screen.getByText("Kyoto", { selector: "mark" })).toBeInTheDocument();
  expect(screen.getByText("1 link")).toBeInTheDocument();
});
