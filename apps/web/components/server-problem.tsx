import { t } from "@/lib/messages";
import { Button } from "./button";

// For when there is nothing to show. It never shows an error code.
export function ServerProblem({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="px-6 py-24 text-center">
      <h2 className="text-title font-semibold">{t("problem.title")}</h2>
      <p className="mt-1 mb-5 text-muted">{t("problem.body")}</p>
      <Button onClick={onRetry}>{t("problem.retry")}</Button>
    </div>
  );
}
