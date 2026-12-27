"use client";

import { Empty } from "@/components/empty";
import { Loading } from "@/components/loading";
import { ServerProblem } from "@/components/server-problem";
import { Page } from "@/components/shell/page";
import { NotesList } from "@/components/spaces/notes-list";
import { t } from "@/lib/messages";
import { useSpace } from "@/lib/space-context";
import { useRecentNotes } from "@/lib/use-links";

// The latest notes. A wide screen also has them beside the links.
export function Notes() {
  const { space } = useSpace();
  const { notes, failed, retry } = useRecentNotes(space.id);
  return (
    <Page title={t("notes.latest")} back={`/spaces/${space.id}`}>
      {failed ? (
        <ServerProblem onRetry={retry} />
      ) : !notes ? (
        <Loading />
      ) : notes.length ? (
        <div className="max-w-[640px]">
          <NotesList notes={notes} />
        </div>
      ) : (
        <Empty title={t("notes.empty")}>
          <p className="mt-1">{t("notes.empty.hint")}</p>
        </Empty>
      )}
    </Page>
  );
}
