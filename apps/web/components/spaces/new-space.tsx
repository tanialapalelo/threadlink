"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Sheet, useSheetClose } from "@/components/sheet";
import { useAccount } from "@/lib/account-context";
import { t } from "@/lib/messages";
import { CreateSpace, EnterCode } from "./space-forms";

// A button that opens the dialog to make a space, or to join one with a code.
export function NewSpace({ className, children }: { className: string; children: ReactNode }) {
  const router = useRouter();
  const { refresh } = useAccount();
  const [open, setOpen] = useState(false);
  // Closing goes back in history, so the next page opens after it.
  const next = useRef<string | null>(null);
  const shown = useRef(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => {
          shown.current = true;
          setOpen(true);
        }} className={className}>
        {children}
      </button>
      {open && (
        <Sheet
          title={t("spaces.new")}
          onClose={() => {
            shown.current = false;
            setOpen(false);
            if (!next.current) return;
            router.push(next.current);
            next.current = null;
          }}
        >
          <Choices
            onChoose={(page) => {
              // Closed before the answer came: the new space is in the list.
              if (shown.current) next.current = page;
              refresh();
            }}
          />
        </Sheet>
      )}
    </>
  );
}

function Choices({ onChoose }: { onChoose: (page: string) => void }) {
  const close = useSheetClose();
  return (
    <>
      <p className="mb-5 text-muted">{t("spaces.new.body")}</p>
      <CreateSpace
        onCreated={(space) => {
          onChoose(`/spaces/${space.id}`);
          close();
        }}
      />
      <div className="mt-6 border-t border-line pt-5">
        <EnterCode
          onCode={(code) => {
            onChoose(`/join/${code}`);
            close();
          }}
        />
      </div>
    </>
  );
}
