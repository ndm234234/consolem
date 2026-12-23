import { useT } from "../core/i18n/I18n";
import { isRunning, queue, type Job } from "../core/ops/queue";
import { toast } from "../ui/toasts";

/** Открыть отчёт, который начал не экран очереди. Место в шапке заняла другая операция — говорит уведомление, из него же
 * отчёт открывают. */
export function useShowReport() {
  const t = useT();
  return (job: Job, said: string) => {
    const open = () => {
      if (isRunning(queue.getState().job)) toast(t("queue.busy"));
      // «Не применено» на карточке — о применении, а не о возврате и удалении
      else queue.setState({ job, open: true, hushed: new Set(job.rows.map((r) => r.uid)) });
    };
    if (isRunning(queue.getState().job)) toast(said, { label: t("queue.report"), run: open });
    else open();
  };
}
