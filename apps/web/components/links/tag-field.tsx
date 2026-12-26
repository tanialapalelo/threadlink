"use client";

import { TextField } from "@/components/text-field";
import { t } from "@/lib/messages";

const SUGGESTIONS = 5;

/** The tags in a text such as "travel, kyoto", each one once. */
export function splitTags(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(",")
    .map((name) => name.trim().replace(/\s+/g, " "))
    .filter((name) => {
      const key = name.toLowerCase();
      if (!name || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

type Props = { value: string; onChange: (value: string) => void; used: string[] };

// Tags, separated by commas, with the ones used before a tap away.
export function TagField({ value, onChange, used }: Props) {
  const chosen = splitTags(value).map((n) => n.toLowerCase());
  const typing = value.split(",").at(-1)?.trim().toLowerCase() ?? "";
  const open = used.filter((name) => !chosen.includes(name.toLowerCase()));
  const matching = typing ? open.filter((name) => name.toLowerCase().startsWith(typing)) : [];
  const suggestions = (matching.length ? matching : open).slice(0, SUGGESTIONS);

  function add(name: string) {
    // What is half typed becomes the tag that was tapped.
    const parts = value.split(",");
    const last = parts.pop() ?? "";
    const rest = splitTags(parts.join(","));
    if (last.trim() && !name.toLowerCase().startsWith(last.trim().toLowerCase())) rest.push(last.trim());
    onChange(`${[...rest, name].join(", ")}, `);
  }

  return (
    <div>
      <TextField
        label={t("form.tags")}
        placeholder={t("form.tags.placeholder")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        className="w-full"
      />
      {suggestions.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3.5 text-caption text-muted">
          {t("form.tags.used")}
          {suggestions.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => add(name)}
              className="min-h-11 max-w-full truncate text-ink underline decoration-control-off/60 underline-offset-3 focus-visible:outline-2 focus-visible:outline-ink"
            >
              {name}
            </button>
          ))}
        </p>
      )}
    </div>
  );
}
