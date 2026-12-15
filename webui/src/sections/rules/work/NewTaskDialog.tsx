import { useLayoutEffect, useRef, useState } from "react";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { asFields, defaults } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import { taskOf, type Task } from "./tasks";
import { useTaskForm, useTaskStart, type TaskDraft } from "./useTaskForm";

interface Props {
  /** Задание уже в системе */
  onCreated?: (task: Task) => void;
  onClose: () => void;
}
/** Новое задание, пока правят правило: черновик правила остаётся на месте. */
export function NewTaskDialog(props: Props) {
  const { kinds, units, domainId } = useTaskStart();
  const [kind] = kinds;
  if (!kind || !units) return null;
  return <Form {...props} kinds={kinds} units={units} first={{ kind: kind.kind, domainId }} />;
}

interface FormProps extends Props {
  kinds: readonly UnitKind[];
  units: readonly Unit[];
  first: Pick<TaskDraft, "kind" | "domainId">;
}
function Form({ kinds, units, first, onCreated, onClose }: FormProps) {
  const t = useT();
  const [task, setTask] = useState<TaskDraft>(() => ({
    ...first,
    name: "",
    properties: { ...defaults(asFields(kinds[0]?.schema)), code: "" },
  }));
  const [busy, setBusy] = useState(false);
  const form = useTaskForm({
    task,
    kinds,
    units,
    onEdit: (next) => setTask((was) => ({ ...was, ...next })),
  });
  const lacks = form.blocks;
  // Окно закрыли, пока шёл запрос: задание в системе есть, но правило — уже другое, в него ничего не ставим
  const live = useRef<{ onCreated: Props["onCreated"] | undefined; onClose: () => void }>(null);
  useLayoutEffect(() => {
    live.current = { onCreated, onClose };
    return () => {
      live.current = null;
    };
  }, [onCreated, onClose]);
  const placed = useRef(false);
  const submit = async () => {
    if (busy || lacks.length) return;
    setBusy(true);
    try {
      const made = await form.run(form.item);
      if (!made) return;
      toast(t("work.createdTask", { name: made.name }));
      if (!live.current) return;
      // Фокус — у нового пункта правила
      placed.current = live.current.onCreated !== undefined;
      live.current.onCreated?.(taskOf(made));
      live.current.onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      wide
      firm
      title={t("work.new.task")}
      onClose={onClose}
      back={() => !placed.current}
      onEnter={() => void submit()}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button primary busy={busy} disabled={lacks.length > 0} onClick={() => void submit()}>
            {t("card.create")}
          </Button>
        </>
      }
    >
      <p className="sub">{t("work.new.taskNow")}</p>
      {form.fields}
      {[...form.groups, ...(form.launch ? [form.launch] : [])].map(({ id, title, body }) => (
        <section key={id} className="wk-part" aria-label={title}>
          <b>{title}</b>
          {body}
        </section>
      ))}
      {lacks.length > 0 && <p className="sub">{lacks.join(". ")}</p>}
    </Dialog>
  );
}
