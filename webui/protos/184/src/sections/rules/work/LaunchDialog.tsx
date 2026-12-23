import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { createAction } from "../../../core/api/action";
import { createUnits } from "../../../core/api/gen/contract";
import type { Unit, UnitsCreateRequest, UnitsCreateResult } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useFieldText } from "../../../form/useFieldText";
import { useValueText } from "../../../form/useValueText";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import { usePage } from "../view";
import { useScenarios } from "./objects";
import { ParamFields } from "./ParamFields";
import { stateOf } from "./runs";
import { showRun } from "./shownRun";
import { lackOf, runTask, taskOf, wrongOf, type Task } from "./tasks";
import { launchKind } from "./useRuns";
import "./runs.css";

const NAME_MAX = 120;
type Params = Record<string, unknown>;
/** Пробелы по краям — не значение. */
const clean = (params: Params): Params =>
  Object.fromEntries(
    Object.entries(params)
      .map(([name, v]) => [name, typeof v === "string" ? v.trim() : v] as const)
      .filter(([, v]) => v !== ""),
  );

interface Props {
  /** Правило с ходом сценария */
  id: string;
  onClose: () => void;
}
/** Запустить сценарий: задать его поля. Запуск — новая корневая работа. */
export function LaunchDialog({ id, onClose }: Props) {
  const t = useT();
  const { of, units, failed } = useScenarios();
  const unit = of(id);
  if (!units && !failed) return null;
  if (unit) return <Form ruleId={id} unit={unit} onClose={onClose} />;
  return (
    <Dialog
      title={t("work.run.launch")}
      onClose={onClose}
      foot={<Button onClick={onClose}>{t("common.close")}</Button>}
    >
      <p>{t(failed ? "work.run.notRead" : "work.run.noScenario")}</p>
    </Dialog>
  );
}

function Form({ ruleId, unit, onClose }: { ruleId: string; unit: Unit; onClose: () => void }) {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const { openTab } = usePage();
  const { label } = useFieldText();
  const problemText = useProblemText();
  const nameOf = useRunName();
  const task = taskOf(unit);
  const [params, setParams] = useState<Params>(() => runTask(task).params ?? {});
  const [bad, setBad] = useState<{ name: string; why: string } | undefined>();
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);
  // Окно закрыли до ответа: человек уже занят другим, его страницу не меняем
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  // Повтор после обрыва не запустит сценарий второй раз
  const [create] = useState(() => createAction<UnitsCreateRequest, UnitsCreateResult>((body) => createUnits(body)));
  const kind = launchKind(system);
  const given = clean(params);
  const [lack] = lackOf(task, given);
  const wrong = wrongOf(task, given);
  const why = !kind ? t("work.run.cannot") : wrong ? t("work.run.wrong", { name: label(...wrong) }) : null;
  const edit = (next: Params) => {
    setParams(next);
    setBad(undefined);
    setRefused("");
  };
  const start = async () => {
    if (busy || why !== null || !kind) return;
    setBusy(true);
    try {
      const { domainId } = unit;
      const { done, failed } = await create({
        items: [
          {
            kind: kind.kind,
            ...(domainId && { domainId }),
            name: nameOf(task, given),
            properties: { kind: unit.uid, params: given },
          },
        ],
      });
      const made = done[0]?.units[0];
      if (!made) {
        const [first] = failed;
        const name = (first?.errors?.[0] ?? first)?.params?.["param"];
        const field = task.fields.find(([x]) => x === name);
        if (field) setBad({ name: field[0], why: t("work.run.wrong", { name: label(...field) }) });
        else setRefused(problemText(first));
        return;
      }
      await client.invalidateQueries({ queryKey: ["units", "runs"] });
      const state = stateOf(made);
      toast(t(state === "wait" || state === "failed" ? `work.run.started.${state}` : "work.run.started"));
      if (!shown.current) return;
      showRun(unit.uid, made.uid);
      openTab({ type: "rule", id: ruleId }, "runs");
      onClose();
    } catch (e) {
      setRefused(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      firm
      title={t("work.run.title", { name: unit.name })}
      onClose={onClose}
      onEnter={() => void start()}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary busy={busy} disabled={why !== null} onClick={() => void start()}>
            {t("work.run.do")}
          </Button>
        </>
      }
    >
      {task.fields.length ? (
        <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
          <div className="wk-launch">
            <ParamFields task={task} params={params} onChange={edit} bad={bad} />
          </div>
        </form>
      ) : (
        <p>{t("work.run.noFields")}</p>
      )}
      {/* Строка есть всегда: иначе окно сдвинется под рукой, когда поле заполнят */}
      <p className="sub">{why ?? (lack ? t("agt.work.launchMissingInWaiting") : "\u00a0")}</p>
      {refused && (
        <div className="nt err" role="alert">
          {refused}
        </div>
      )}
    </Dialog>
  );
}

/** Имя запуска: первое заполненное поле, по нему запуск узнают в списке. */
function useRunName() {
  const valueText = useValueText();
  return ({ name, fields }: Task, params: Params) => {
    const first = fields.find(([x]) => params[x] !== undefined && typeof params[x] !== "boolean");
    return (first ? valueText(first[1], params[first[0]]) : name).slice(0, NAME_MAX);
  };
}
