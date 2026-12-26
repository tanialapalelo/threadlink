"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "@/lib/messages";
import { Button } from "./button";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const DRAG_TO_CLOSE_PX = 80;
const HISTORY_MARK = "threadlinkSheet";
let opened = 0;

const CloseContext = createContext<() => void>(() => {});

// For buttons inside a sheet that close it, such as Done. It also removes the history entry the sheet added.
export function useSheetClose() {
  return useContext(CloseContext);
}

type SheetProps = { title: string; onClose: () => void; children: ReactNode };

// A bottom sheet on a phone, a centered dialog from 900px. Render it only while open.
// Focus goes to the element marked data-autofocus, otherwise to the first control in the content.
export function Sheet({ title, onClose, children }: SheetProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dragStart = useRef<number | null>(null);
  const [drag, setDrag] = useState(0);
  // Which history entry is this sheet's, and whether it can still be closed: a
  // late answer to something it started must not close the next one.
  const [mark] = useState(() => ++opened);
  const open = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Closing goes through history, so the entry added on open is removed and Back means the same thing.
  const close = useCallback(() => {
    if (!open.current) return;
    open.current = false;
    if (window.history.state?.[HISTORY_MARK] === mark) window.history.back();
    else onCloseRef.current();
  }, [mark]);

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target =
      panel.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      content.current?.querySelector<HTMLElement>(FOCUSABLE) ??
      panel.current;
    target?.focus();
    return () => before?.focus();
  }, []);

  useEffect(() => {
    open.current = true;
    const state = { ...window.history.state, [HISTORY_MARK]: mark };
    // An entry of a sheet that is gone is used again.
    if (window.history.state?.[HISTORY_MARK]) window.history.replaceState(state, "");
    else window.history.pushState(state, "");
    const onPop = () => onCloseRef.current();
    window.addEventListener("popstate", onPop);
    return () => {
      open.current = false;
      window.removeEventListener("popstate", onPop);
    };
  }, [mark]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        close();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !panel.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panel.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  function onPointerDown(e: React.PointerEvent) {
    dragStart.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (dragStart.current !== null) setDrag(Math.max(0, e.clientY - dragStart.current));
  }
  function onPointerUp(e: React.PointerEvent) {
    if (dragStart.current === null) return;
    const moved = e.clientY - dragStart.current;
    dragStart.current = null;
    setDrag(0);
    if (moved > DRAG_TO_CLOSE_PX) close();
  }

  // On the page itself: inside something sticky, the tab bar would cover it.
  return createPortal(
    <CloseContext.Provider value={close}>
      <div data-testid="scrim" onClick={close} className="fixed inset-0 z-20 bg-scrim" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={drag ? { bottom: -drag } : undefined}
        className="fixed inset-x-0 bottom-0 z-30 max-h-[90dvh] overflow-y-auto rounded-t-sheet bg-bg px-5 pt-2.5 pb-[calc(26px+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(32,29,24,0.12)] outline-none motion-safe:animate-[sheet-in_200ms_ease-out] min-[900px]:inset-x-auto min-[900px]:top-1/2 min-[900px]:bottom-auto min-[900px]:left-1/2 min-[900px]:w-[480px] min-[900px]:max-w-[calc(100vw-32px)] min-[900px]:-translate-x-1/2 min-[900px]:-translate-y-1/2 min-[900px]:rounded-frame min-[900px]:p-6 min-[900px]:shadow-none min-[900px]:motion-safe:animate-none"
      >
        <div
          data-testid="handle"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="mx-auto -mt-2.5 flex h-6 w-24 touch-none items-center justify-center min-[900px]:hidden"
        >
          <span aria-hidden className="h-1 w-10 rounded-sm bg-control-off/60" />
        </div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <h2 id={titleId} className="font-serif text-[22px] leading-tight font-medium">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("sheet.close")}
            className="-mr-3 flex min-h-11 min-w-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
          >
            <X aria-hidden strokeWidth={1.5} size={22} />
          </button>
        </div>
        <div ref={content}>{children}</div>
      </div>
    </CloseContext.Provider>,
    document.body,
  );
}

type ConfirmProps = {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onClose: () => void;
};

function ConfirmButtons({ confirm, cancel, onConfirm }: Pick<ConfirmProps, "confirm" | "cancel" | "onConfirm">) {
  const close = useSheetClose();
  return (
    <div className="grid gap-2">
      <Button
        onClick={() => {
          onConfirm();
          close();
        }}
        className="h-[50px] w-full"
      >
        {confirm}
      </Button>
      {/* There is no red: the ink button says exactly what it does, and focus starts on the safe one. */}
      <Button variant="secondary" data-autofocus onClick={close} className="h-[50px] w-full">
        {cancel}
      </Button>
    </div>
  );
}

// A question about something destructive. Focus starts on the safe button.
export function ConfirmDialog({ title, body, confirm, cancel, onConfirm, onClose }: ConfirmProps) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mb-5 text-muted">{body}</p>
      <ConfirmButtons confirm={confirm} cancel={cancel} onConfirm={onConfirm} />
    </Sheet>
  );
}
