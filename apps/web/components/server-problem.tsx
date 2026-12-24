import { t } from "@/lib/messages";
import { Button } from "./button";

// For when there is nothing to show. It never shows an error code.
export function ServerProblem({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="px-5 pt-36 text-center">
      <h2 className="mb-1.5 font-serif text-[22px] leading-tight font-medium">{t("problem.title")}</h2>
      <p className="mb-5 text-muted">{t("problem.body")}</p>
      <Button onClick={onRetry}>{t("problem.retry")}</Button>
    </div>
  );
}
