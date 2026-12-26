import { Fragment } from "react";

// Shows `text` with the words of a search marked.
export function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  // Splitting on a group puts every match at an odd place.
  return text.split(new RegExp(`(${pattern})`, "gi")).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded-[2px] bg-hit text-inherit shadow-[0_0_0_1px_var(--color-hit)]">
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
