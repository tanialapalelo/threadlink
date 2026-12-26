import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { Marked } from "./marked";

test("marks every word, as it is written, and takes signs literally", () => {
  const { container } = render(<Marked text="Kyoto by train (kyoto)" words={["KYOTO", "(", ".*"]} />);
  expect([...container.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Kyoto", "(", "kyoto"]);
  expect(container).toHaveTextContent("Kyoto by train (kyoto)");
});
