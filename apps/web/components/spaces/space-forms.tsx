"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { Problem } from "@/components/problem";
import { TextField } from "@/components/text-field";
import { ApiError, isSignedOut } from "@/lib/api";
import { t, type MessageKey } from "@/lib/messages";
import { createSpace, isCode, readCode, SPACE_NAME_MAX, type Space } from "@/lib/spaces";

/** What to say when a space could not be made or joined. */
export function spaceProblem(err: unknown): MessageKey {
  if (!(err instanceof ApiError)) return "error.retry";
  if (err.code === "too_many_spaces") return "spaces.too-many";
  return err.code === "space_full" ? "join.full" : "error.retry";
}

export function CreateSpace({ onCreated }: { onCreated: (space: Space) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  // A second tap can arrive before the button is disabled.
  const sending = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current || !name.trim()) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    try {
      onCreated(await createSpace(name.trim()));
    } catch (err) {
      if (!isSignedOut(err)) setProblem(spaceProblem(err));
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label={t("spaces.name")}
        placeholder={t("spaces.name.placeholder")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={SPACE_NAME_MAX}
        autoComplete="off"
      />
      <Button type="submit" disabled={busy || !name.trim()}>
        {t("spaces.create")}
      </Button>
      {problem && <Problem>{t(problem)}</Problem>}
    </form>
  );
}

/** For an invite that arrived as a code. The whole link works too. */
export function EnterCode({ onCode }: { onCode: (code: string) => void }) {
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = readCode(text);
    if (isCode(code)) onCode(code);
    else setWrong(true);
  }

  return (
    <form onSubmit={submit} className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <TextField
          label={t("spaces.code")}
          placeholder={t("spaces.code.placeholder")}
          error={wrong ? t("spaces.code.wrong") : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setWrong(false);
          }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </div>
      <Button type="submit" variant="secondary" disabled={!text.trim()} className="mt-[26px] desk:min-h-10">
        {t("join.submit")}
      </Button>
    </form>
  );
}
