"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { Switch } from "@/components/switch";
import { isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { deviceState, getStatus, putSettings, turnOn, type DeviceState, type Settings, type Status } from "@/lib/push";

type State = { status: Status; device: DeviceState };

// Which notifications to get, and when not. Switches save at once.
export function NotificationSettings() {
  const [state, setState] = useState<State | "loading" | "failed">("loading");
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  // Changes are saved one after the other, so the last one wins.
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    Promise.all([getStatus(), deviceState()]).then(
      ([status, device]) => {
        if (!cancelled) setState({ status, device });
      },
      (err: unknown) => {
        if (!cancelled && !isSignedOut(err)) setState("failed");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "loading") return null;
  if (state === "failed") return <Hint>{t("notifications.failed")}</Hint>;
  const { status, device } = state;
  if (!status.public_key) return <Hint>{t("notifications.not-here")}</Hint>;
  if (device === "none") return <Hint>{t("notifications.none")}</Hint>;
  if (device === "ios") return <Hint>{t("notifications.ios")}</Hint>;
  if (device === "blocked") return <Hint>{t("notifications.blocked")}</Hint>;
  if (device === "off") {
    return (
      <div className="mt-3">
        <p className="mb-4 text-muted">{t("notifications.off")}</p>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setProblem(false);
            try {
              setState({ status, device: await turnOn(status.public_key) });
            } catch {
              setProblem(true);
            }
            setBusy(false);
          }}
        >
          {t("notifications.turn-on")}
        </Button>
        {problem && <Problem className="mt-2">{t("error.retry")}</Problem>}
      </div>
    );
  }

  function change(part: Partial<Settings>) {
    const next = { ...status, ...part, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" };
    setState({ status: next, device });
    setProblem(false);
    const { links, notes, quiet, quiet_from, quiet_until, timezone } = next;
    saving.current = saving.current
      .then(() => putSettings({ links, notes, quiet, quiet_from, quiet_until, timezone }))
      .catch(async () => {
        setProblem(true);
        // Show what is really stored.
        const stored = await getStatus().catch(() => null);
        if (stored) setState({ status: stored, device });
      });
  }

  return (
    <div className="mt-2">
      <SettingRow
        title={t("notifications.links")}
        hint={t("notifications.links.hint")}
        control={<Switch label={t("notifications.links")} checked={status.links} onChange={(on) => change({ links: on })} />}
      />
      <SettingRow
        title={t("notifications.notes")}
        hint={t("notifications.notes.hint")}
        control={<Switch label={t("notifications.notes")} checked={status.notes} onChange={(on) => change({ notes: on })} />}
      />
      <SettingRow
        title={t("notifications.quiet")}
        hint={status.quiet ? t("notifications.quiet.hint", { place: place() }) : t("notifications.quiet.off")}
        control={
          <Switch label={t("notifications.quiet")} checked={status.quiet} onChange={(on) => change({ quiet: on })} />
        }
      />
      {status.quiet && (
        <div className="flex flex-wrap gap-4 pb-2">
          <TimeField
            label={t("notifications.from")}
            value={status.quiet_from}
            onChange={(quiet_from) => change({ quiet_from })}
          />
          <TimeField
            label={t("notifications.until")}
            value={status.quiet_until}
            onChange={(quiet_until) => change({ quiet_until })}
          />
        </div>
      )}
      {problem && <Problem className="mt-2">{t("error.retry")}</Problem>}
    </div>
  );
}

// "Jakarta" from "Asia/Jakarta".
function place(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return zone.split("/").at(-1)?.replaceAll("_", " ") ?? zone;
}

function SettingRow({ title, hint, control }: { title: string; hint: string; control: ReactNode }) {
  return (
    <div className="flex min-h-15 items-center gap-4 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="text-caption text-muted">{hint}</p>
      </div>
      {control}
    </div>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2.5 pt-3 text-muted">
      {label}
      <input
        type="time"
        value={value}
        // Empty while a part of it is being typed.
        onChange={(e) => e.target.value && onChange(e.target.value.slice(0, 5))}
        className="field w-auto"
      />
    </label>
  );
}

function Hint({ children }: { children: string }) {
  return <p className="mt-2 text-muted">{children}</p>;
}
