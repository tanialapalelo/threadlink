"use client";

import { useState } from "react";
import { Banner } from "@/components/banner";
import { Button } from "@/components/button";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { SettingRow } from "@/components/setting-row";
import { ConfirmDialog, Sheet, useSheetClose } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { TextField } from "@/components/text-field";
import { t } from "@/lib/messages";

function Done() {
  const close = useSheetClose();
  return (
    <Button onClick={close} className="h-[50px] w-full">
      {t("parts.sheet.done")}
    </Button>
  );
}

export function SheetDemo() {
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => setSheet(true)}>
        {t("parts.sheet.open")}
      </Button>
      <Button variant="secondary" onClick={() => setConfirm(true)}>
        {t("parts.confirm.open")}
      </Button>
      {sheet && (
        <Sheet title={t("parts.sheet.title")} onClose={() => setSheet(false)}>
          <p className="mb-4 text-muted">{t("parts.sheet.body")}</p>
          <div className="mb-4">
            <TextField label={t("parts.field.label")} />
          </div>
          <Done />
        </Sheet>
      )}
      {confirm && (
        <ConfirmDialog
          title={t("parts.confirm.title")}
          body={t("parts.confirm.body")}
          confirm={t("parts.confirm.yes")}
          cancel={t("parts.confirm.no")}
          onConfirm={() => {}}
          onClose={() => setConfirm(false)}
        />
      )}
    </div>
  );
}

export function SwitchDemo() {
  const [on, setOn] = useState(true);
  return (
    <SettingRow
      title={t("parts.switch.row")}
      hint={t("parts.switch.hint")}
      control={<Switch label={t("parts.switch.row")} checked={on} onChange={setOn} />}
    />
  );
}

export function ProblemDemo() {
  const [loaded, setLoaded] = useState(false);
  if (loaded) return <p>{t("parts.problem.loaded")}</p>;
  return <ServerProblem onRetry={() => setLoaded(true)} />;
}

export function BannersDemo() {
  return <Banner>{t("stale.banner")}</Banner>;
}

export function ButtonsDemo() {
  return (
    <div className="flex max-w-sm flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button>{t("parts.button.primary")}</Button>
        <Button variant="secondary">{t("parts.button.secondary")}</Button>
        <Button disabled>{t("parts.button.disabled")}</Button>
      </div>
      <TextField label={t("parts.field.label")} error={t("parts.field.error")} defaultValue="x" />
    </div>
  );
}

export function LoadingDemo() {
  return <LoadingFeed />;
}
