import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { Button } from "./button";
import { ConfirmDialog, Sheet } from "./sheet";

function Demo({ destructive = false }: { destructive?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && !destructive && (
        <Sheet title="Name your space" onClose={() => setOpen(false)}>
          <input aria-label="Name" />
          <Button>Done</Button>
        </Sheet>
      )}
      {open && destructive && (
        <ConfirmDialog
          title="Delete?"
          body="Sure"
          confirm="Delete tag"
          cancel="Keep it"
          onConfirm={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

async function open(destructive = false) {
  render(<Demo destructive={destructive} />);
  const trigger = screen.getByRole("button", { name: "Open" });
  trigger.focus();
  fireEvent.click(trigger);
  await screen.findByRole("dialog");
  return trigger;
}

test("is a modal dialog with a title", async () => {
  await open();
  expect(screen.getByRole("dialog", { name: "Name your space" })).toHaveAttribute("aria-modal", "true");
});

test("is a bottom sheet on a phone and a centered dialog from 900px", async () => {
  await open();
  const d = screen.getByRole("dialog");
  expect(d).toHaveClass("bottom-0", "rounded-t-sheet");
  expect(d).toHaveClass("min-[900px]:top-1/2", "min-[900px]:bottom-auto", "min-[900px]:-translate-y-1/2");
});

test("Escape closes it and focus returns to the trigger", async () => {
  const trigger = await open();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(trigger).toHaveFocus();
});

test("the scrim closes it", async () => {
  await open();
  fireEvent.click(screen.getByTestId("scrim"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("the browser's Back button closes it", async () => {
  await open();
  act(() => window.history.back());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("dragging the handle down closes it, a short drag does not", async () => {
  await open();
  const handle = screen.getByTestId("handle");
  fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientY: 130, pointerId: 1 });
  fireEvent.pointerUp(handle, { clientY: 130, pointerId: 1 });
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientY: 260, pointerId: 1 });
  fireEvent.pointerUp(handle, { clientY: 260, pointerId: 1 });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("focus moves into the sheet and Tab stays inside it", async () => {
  await open();
  const done = screen.getByRole("button", { name: "Done" });
  const close = screen.getByRole("button", { name: "Close" });
  expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  // Close is first in the tab order, Done is last.
  done.focus();
  fireEvent.keyDown(done, { key: "Tab" });
  expect(close).toHaveFocus();
  fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
  expect(done).toHaveFocus();
});

test("in a destructive question focus starts on the safe button", async () => {
  await open(true);
  expect(screen.getByRole("button", { name: "Keep it" })).toHaveFocus();
});

test("the close button is 44px and named", async () => {
  await open();
  expect(screen.getByRole("button", { name: "Close" })).toHaveClass("min-h-11", "min-w-11");
});

test("is on the page itself, so nothing sticky around it can cover it", () => {
  render(
    <div className="sticky z-[5]">
      <Sheet title="Filter" onClose={() => {}}>
        <p>{"content"}</p>
      </Sheet>
    </div>,
  );
  expect(screen.getByRole("dialog").parentElement).toBe(document.body);
});
