import type { ReactNode } from "react";

type Props = { title: string; hint?: string; control: ReactNode };

export function SettingRow({ title, hint, control }: Props) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 border-t border-line py-2.5">
      <div className="min-w-0">
        <b className="block truncate font-medium">{title}</b>
        {hint && <small className="block text-caption text-muted">{hint}</small>}
      </div>
      {control}
    </div>
  );
}
