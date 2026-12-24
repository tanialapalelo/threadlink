import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import Feed from "./feed/page";
import Saved from "./saved/page";
import Space from "./space/page";
import ShellLayout from "./layout";

vi.mock("next/navigation", () => ({ usePathname: () => "/feed" }));

test.each([
  ["Feed", Feed],
  ["Saved", Saved],
  ["Pair", Space],
])("the %s page has only its title", (title, Page) => {
  render(<Page />);
  expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
});

test("the shell has navigation, the page and an empty detail pane", () => {
  render(
    <ShellLayout>
      <p>page</p>
    </ShellLayout>,
  );
  expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  expect(screen.getByRole("main")).toHaveTextContent("page");
  expect(screen.getByRole("complementary", { name: "Details" })).toBeEmptyDOMElement();
});
