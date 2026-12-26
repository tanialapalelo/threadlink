"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { SettingRow } from "@/components/setting-row";
import { Switch } from "@/components/switch";
import { isSignedOut } from "@/lib/api";
import { t } from "@/lib/messages";
import { deviceState, getStatus, putSettings, turnOn, type DeviceState, type Settings, type Status } from "@/lib/push";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";

type State = { status: Status; device: DeviceState };

// Which notifications to get, and when not. Switches save at once.
export function NotificationSettings() {
  const { space } = useSpace();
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
      <div className="px-5 py-3">
        <p className="mb-3 text-muted">{t("notifications.off")}</p>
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
        {problem && (
          <p role="alert" className="mt-2">
            {t("error.retry")}
          </p>
        )}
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

  const name = otherName(space);
  const links = name ? t("notifications.links", { name }) : t("notifications.links.alone");
  const notes = name ? t("notifications.notes", { name }) : t("notifications.notes.alone");
  return (
    <div className="px-5">
      <SettingRow
        title={links}
        control={<Switch label={links} checked={status.links} onChange={(on) => change({ links: on })} />}
      />
      <SettingRow
        title={notes}
        control={<Switch label={notes} checked={status.notes} onChange={(on) => change({ notes: on })} />}
      />
      <div className="mt-6">
        <SettingRow
          title={t("notifications.quiet")}
          control={
            <Switch label={t("notifications.quiet")} checked={status.quiet} onChange={(on) => change({ quiet: on })} />
          }
        />
        {status.quiet && (
          <>
            <TimeRow
              label={t("notifications.from")}
              value={status.quiet_from}
              onChange={(quiet_from) => change({ quiet_from })}
            />
            <TimeRow
              label={t("notifications.until")}
              value={status.quiet_until}
              onChange={(quiet_until) => change({ quiet_until })}
            />
          </>
        )}
      </div>
      <p className="border-t border-line pt-3 text-caption text-muted">
        {status.quiet ? t("notifications.quiet.hint", { place: place() }) : t("notifications.quiet.off")}
      </p>
      {problem && (
        <p role="alert" className="mt-2">
          {t("error.retry")}
        </p>
      )}
    </div>
  );
}

// "Jakarta" from "Asia/Jakarta".
function place(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return zone.split("/").at(-1)?.replaceAll("_", " ") ?? zone;
}

function TimeRow({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex min-h-14 items-center justify-between gap-4 border-t border-line py-1.5 font-medium">
      {label}
      <input
        type="time"
        value={value}
        // Empty while a part of it is being typed.
        onChange={(e) => e.target.value && onChange(e.target.value.slice(0, 5))}
        className="min-h-11 rounded-control border border-line bg-surface px-3 font-normal focus-visible:outline-2 focus-visible:outline-ink"
      />
    </label>
  );
}

function Hint({ children }: { children: string }) {
  return <p className="px-5 py-3 text-muted">{children}</p>;
}
