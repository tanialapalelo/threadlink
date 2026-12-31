"use client";

import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/button";
import { Empty } from "@/components/empty";
import { IconButton } from "@/components/icon-button";
import { Loading } from "@/components/loading";
import { Problem } from "@/components/problem";
import { ServerProblem } from "@/components/server-problem";
import { ConfirmDialog } from "@/components/sheet";
import { Page } from "@/components/shell/page";
import { ApiError } from "@/lib/api";
import { deleteTag, renameTag, type TagCount } from "@/lib/links";
import { focusTitle } from "@/lib/focus";
import { linkCount, t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { useTags } from "@/lib/use-links";

// Every tag of the space, to open, rename or delete.
export function Tags() {
  const { space } = useSpace();
  const { tags, failed, retry } = useTags(space.id);
  return (
    <Page title={t("tags.title")} back={`/spaces/${space.id}`}>
      {failed ? (
        <ServerProblem onRetry={retry} />
      ) : !tags ? (
        <Loading />
      ) : tags.length ? (
        <>
          <p className="mb-4 text-muted">{t("tags.shared")}</p>
          <ul className="grid items-start gap-3 desk:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
            {tags.map((tag) => (
              // The name in the key: a rename by somebody else shows up.
              <TagItem key={`${tag.id} ${tag.name}`} tag={tag} />
            ))}
          </ul>
        </>
      ) : (
        <Empty title={t("tags.empty")}>
          <p className="mt-1">{t("tags.empty.hint")}</p>
        </Empty>
      )}
    </Page>
  );
}

function TagItem({ tag }: { tag: TagCount }) {
  const { space, refresh } = useSpace();
  const [name, setName] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function rename(event: FormEvent) {
    event.preventDefault();
    const wanted = name?.trim();
    if (!wanted) return;
    setProblem(null);
    if (wanted === tag.name) {
      setName(null);
      return;
    }
    setBusy(true);
    try {
      await renameTag(space.id, tag.id, wanted);
      refresh();
    } catch (err) {
      const taken = err instanceof ApiError && err.code === "tag_exists";
      setProblem(taken ? t("tags.exists", { name: wanted }) : t("error.retry"));
    }
    setBusy(false);
  }

  async function remove() {
    setProblem(null);
    setBusy(true);
    try {
      await deleteTag(space.id, tag.id);
      focusTitle();
      refresh();
    } catch {
      setProblem(t("error.retry"));
    }
    setBusy(false);
  }

  return (
    <li className="rounded-card border border-line py-2 pr-2 pl-4">
      {name === null ? (
        <div className="flex min-h-11 items-center">
          <Link href={`/spaces/${space.id}?tag=${tag.id}`} className="mr-auto min-w-0 rounded-tag hover:text-accent-ink">
            <span className="block truncate font-medium">{tag.name}</span>
            <span className="block text-caption text-muted">{linkCount(tag.links)}</span>
          </Link>
          <IconButton label={t("tags.rename", { name: tag.name })} disabled={busy} onClick={() => setName(tag.name)}>
            <Pencil aria-hidden strokeWidth={1.6} size={18} />
          </IconButton>
          <IconButton label={t("tags.delete.label", { name: tag.name })} disabled={busy} onClick={() => setAsking(true)}>
            <Trash2 aria-hidden strokeWidth={1.6} size={18} />
          </IconButton>
        </div>
      ) : (
        <form onSubmit={rename} className="-ml-2 flex gap-2">
          <input
            autoFocus
            aria-label={t("tags.name", { name: tag.name })}
            value={name}
            maxLength={30}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setName(null);
            }}
            autoComplete="off"
            autoCapitalize="none"
            className="field min-w-0 flex-1"
          />
          <Button type="submit" disabled={busy || !name.trim()} className="desk:min-h-10">
            {t("save")}
          </Button>
        </form>
      )}
      {problem && <Problem className="py-1 text-caption">{problem}</Problem>}
      {asking && (
        <ConfirmDialog
          title={t("tags.delete.title", { name: tag.name })}
          body={
            tag.links === 0
              ? t("tags.delete.body.none")
              : tag.links === 1
                ? t("tags.delete.body.one")
                : t("tags.delete.body", { n: String(tag.links) })
          }
          confirm={t("tags.delete.yes")}
          cancel={t("keep")}
          onConfirm={() => void remove()}
          onClose={() => setAsking(false)}
        />
      )}
    </li>
  );
}
