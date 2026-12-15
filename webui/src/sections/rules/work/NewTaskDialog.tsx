import { useState } from "react";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { asFields, defaults } from "../../../form/schema";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { toast } from "../../../ui/toasts";
import { useTaskForm, useTaskStart, type TaskDraft } from "./useTaskForm";

interface Props {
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
function Form({ kinds, units, first, onClose }: FormProps) {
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
  const submit = async () => {
    if (busy || lacks.length) return;
    setBusy(true);
    try {
      const made = await form.run(form.item);
      if (!made) return;
      toast(t("work.createdTask", { name: made.name }));
      onClose();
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
