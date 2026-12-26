"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { IconButton } from "@/components/icon-button";
import { Empty } from "@/components/links/link-list";
import { LoadingFeed } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { ConfirmDialog } from "@/components/sheet";
import { ApiError } from "@/lib/api";
import { deleteTag, renameTag, type TagCount } from "@/lib/links";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { otherName } from "@/lib/spaces";
import { useTags } from "@/lib/use-links";

export function Tags({ editing }: { editing: boolean }) {
  const { space } = useSpace();
  const { tags, failed, retry } = useTags();
  if (failed) return <ServerProblem onRetry={retry} />;
  if (!tags) return <LoadingFeed />;
  if (!tags.length) {
    return (
      <Empty title={t("tags.empty")}>
        {!space.closed && <p className="mt-1.5 text-muted">{t("tags.empty.hint")}</p>}
      </Empty>
    );
  }
  if (editing && !space.closed) {
    const name = otherName(space);
    return (
      <div className="pt-3.5">
        <ul>
          {tags.map((tag) => (
            // The name in the key: a rename by the other person shows up.
            <EditTag key={`${tag.id} ${tag.name}`} tag={tag} />
          ))}
        </ul>
        {name && <p className="px-5 pt-3 text-caption text-muted">{t("tags.shared", { name })}</p>}
      </div>
    );
  }
  return (
    <ul>
      {tags.map((tag) => (
        <li key={tag.id} className="mx-5 border-b border-line">
          <Link
            href={`/feed?tag=${tag.id}`}
            className="flex min-h-14 items-center justify-between gap-4 text-[16px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
          >
            <span className="truncate">{tag.name}</span>
            <span className="text-caption text-muted">
              <span aria-hidden>{tag.links}</span>
              <span className="sr-only">{links(tag.links)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function links(n: number): string {
  return n === 1 ? t("count.link") : t("count.links", { n: String(n) });
}

function EditTag({ tag }: { tag: TagCount }) {
  const { space, refresh } = useSpace();
  const [name, setName] = useState(tag.name);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function rename() {
    const wanted = name.trim();
    setProblem(null);
    if (!wanted) setName(tag.name);
    if (!wanted || wanted === tag.name) return;
    try {
      await renameTag(space.id, tag.id, wanted);
      refresh();
    } catch (err) {
      const taken = err instanceof ApiError && err.code === "tag_exists";
      setProblem(taken ? t("tags.exists", { name: wanted }) : t("error.retry"));
    }
  }

  async function remove() {
    setProblem(null);
    try {
      await deleteTag(space.id, tag.id);
      refresh();
    } catch {
      setProblem(t("error.retry"));
    }
  }

  return (
    <li className="py-1 pr-2 pl-5">
      <div className="flex items-center gap-1">
        <input
          aria-label={t("tags.rename", { name: tag.name })}
          value={name}
          maxLength={30}
          onChange={(e) => setName(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          autoComplete="off"
          autoCapitalize="none"
          className="min-h-[46px] min-w-0 flex-1 rounded-input border border-line bg-surface px-3 text-[16px] focus-visible:outline-2 focus-visible:outline-ink"
        />
        <IconButton label={t("tags.delete.label", { name: tag.name })} onClick={() => setAsking(true)}>
          <Trash2 aria-hidden strokeWidth={1.5} size={20} />
        </IconButton>
      </div>
      {problem && (
        <p role="alert" className="pt-1 text-caption">
          {problem}
        </p>
      )}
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
          cancel={t("tags.delete.no")}
          onConfirm={() => void remove()}
          onClose={() => setAsking(false)}
        />
      )}
    </li>
  );
}
