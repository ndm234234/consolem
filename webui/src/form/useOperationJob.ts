import { useMemo } from "react";
import { createAction } from "../core/api/action";
import { createOperation } from "../core/api/gen/contract";
import type { Operation, OperationItemRequest, OperationRequest, Unit } from "../core/api/gen/contract.schemas";
import { useProblemText } from "../core/i18n/useProblemText";
import { useSystem } from "../core/kinds/SystemProvider";
import { withWants } from "../core/ops/kept";
import { showRefused, type JobRow } from "../core/ops/queue";
import { toast } from "../ui/toasts";
import { useJob } from "./useJob";

/** Операция окна со своим планом: запуск, ход, отчёт. Сервер не принял — отчёт, из которого её отправляют снова. */
export function useOperationJob() {
  const job = useJob();
  const system = useSystem();
  const problemText = useProblemText();
  const run = useMemo(() => {
    const params = system.feature("autoRules") ? { autoRules: true } : undefined;
    return createAction<OperationRequest, Operation>((body) => createOperation(body, params));
  }, [system]);
  /** changed — объекты операции: их версии, по которым построен план. Правку после плана сервер не даст затереть. */
  return async (
    title: string,
    items: readonly OperationItemRequest[],
    changed: readonly Pick<Unit, "uid" | "version">[],
    report: readonly JobRow[],
  ) => {
    const rows = withWants(report, items, changed);
    const send = async (named: string) => {
      const started = await run({
        items: [...items],
        expectedVersions: Object.fromEntries(changed.map(({ uid, version }) => [uid, version])),
        wait: true,
      });
      job.run(named, started, rows).catch((e: unknown) => {
        toast(problemText(e));
      });
    };
    const refuse = (error: unknown) => {
      showRefused(title, rows, { error, again: (named) => send(named).catch(refuse) });
    };
    await send(title).catch(refuse);
  };
}
