import { useEffect, useState, type ReactNode } from "react";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { nav } from "../../../core/nav/nav";
import { pageOption, pagePlace, parsePage, type Page } from "../../../core/nav/rulesPage";
import { asFields, defaults, solve } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { toast } from "../../../ui/toasts";
import { FootBar } from "../editor/FootBar";
import { PageHead } from "../parts";
import { useRuleActions } from "../useRuleActions";
import { dropDraft, useView, view, type NewTask } from "../view";
import { TaskPlan } from "./TaskPlan";
import { useTaskForm, useTaskStart } from "./useTaskForm";
import "./work.css";

/** Новое задание: черновик, на сервере появится по «Применить». from — что копируют. */
export function NewTaskPage({ from, gone }: { from: string; gone: ReactNode }) {
  const t = useT();
  const { kinds, units, domainId } = useTaskStart();
  const option = pageOption({ type: "newTask", from });
  const edited = useView((s) => (s.newTask?.option === option ? s.newTask : null));
  if (!kinds.length) return gone;
  if (!units) return <div className="sc" aria-busy="true" />;
  const source = units.find((u) => u.uid === from);
  // Источник удалили: правленой копии он уже не нужен, а нетронутую показать не из чего
  if (from && !source)
    return edited ? <Form first={edited} kinds={kinds} units={units} /> : <Lost option={option}>{gone}</Lost>;
  const kind = kinds.find((k) => k.kind === source?.kind) ?? kinds[0];
  if (!kind) return gone;
  const schema = asFields(kind.schema);
  // И то, что форма не рисует: словарь, список объектов. Пропал бы — копия работала бы иначе
  const copied = Object.entries(solve(schema, source?.properties ?? {}).properties ?? {}).flatMap(([name, p]) => {
    const value = source?.properties[name];
    return p.readOnly || p["x-future"] || value === undefined ? [] : [[name, value] as const];
  });
  const first: NewTask = {
    option,
    kind: kind.kind,
    domainId: source?.domainId ?? domainId,
    name: source ? t("rules.copyName", { name: source.name }) : "",
    // Код у каждого свой: копия его не берёт
    properties: { ...defaults(schema), ...Object.fromEntries(copied), code: "" },
    secrets: Object.keys(source?.secrets ?? {}),
  };
  return <Form first={first} kinds={kinds} units={units} />;
}

/** Копировать больше нечего: и черновика копии больше нет. */
function Lost({ option, children }: { option: string; children: ReactNode }) {
  useEffect(() => {
    if (view.getState().draft?.option === option) dropDraft();
  }, [option]);
  return children;
}

interface Props {
  first: NewTask;
  kinds: readonly UnitKind[];
  /** Что уже есть: код у каждого свой */
  units: readonly Unit[];
}
function Form({ first: given, kinds, units }: Props) {
  const t = useT();
  const fieldText = useFieldText();
  const { undoCreate } = useRuleActions();
  const [first] = useState(given);
  const [plan, setPlan] = useState(false);
  // Черновик ждёт, пока смотрят другие страницы
  const task = useView((s) => (s.newTask?.option === first.option ? s.newTask : null)) ?? first;
  const form = useTaskForm({
    task,
    kinds,
    units,
    onEdit: (next) => view.setState({ newTask: { ...task, ...next } }),
  });
  const title = task.name.trim() || t("work.new.task");
  useEffect(() => {
    view.setState({ draft: { id: null, option: first.option, task: title } });
  }, [title, first.option]);

  const drop = () => {
    const page = parsePage(first.option);
    const from = page.type === "newTask" && units.some((u) => u.uid === page.from) ? page.from : "";
    const back: Page = from ? { type: "task", id: from } : { type: "tasks" };
    dropDraft();
    nav.getState().go(pagePlace(back));
  };
  const submit = async () => {
    const made = await form.run(form.item);
    setPlan(false);
    if (!made) return;
    dropDraft();
    nav.getState().go(pagePlace({ type: "task", id: made.uid }));
    toast(t("work.createdTask", { name: made.name }), {
      label: t("common.undo"),
      run: () => void undoCreate(made.uid),
    });
  };

  const fields = asFields(kinds.find((k) => k.kind === task.kind)?.schema).properties ?? {};
  // Ввели заново — говорить не о чем
  const secrets = task.secrets
    .filter((key) => fields[key] && !task.properties[key])
    .map((key) => `«${fieldText.label(key, fields[key] ?? {})}»`);
  const created = { label: t("rules.c.created"), before: "—", after: t("work.willCreateTask", { name: title }) };
  const changes = [created, ...form.changes];
  return (
    <>
      <PageHead
        under={t("rules.work.tasks")}
        title={
          <span className="rl-h1" title={title}>
            <span className="rl-ic">
              <Icon name="puzzle" size={14} />
            </span>{" "}
            {title}
          </span>
        }
        sub={t("work.new.taskSub")}
      />
      <div className="sc">
        <Sections
          page="work.task"
          items={[
            { id: "what", title: t("work.what"), body: form.fields },
            ...form.groups,
            ...(form.launch ? [form.launch] : []),
          ]}
        />
      </div>
      <FootBar name={title} changes={changes} onReset={drop} onPlan={() => setPlan(true)} />
      {plan && (
        <TaskPlan
          name={title}
          changes={changes}
          blocks={form.blocks}
          note={[
            t("work.plan.newTask"),
            ...(secrets.length ? [t("work.plan.secrets", { list: secrets.join(", ") })] : []),
          ].join(" ")}
          onClose={() => setPlan(false)}
          onApply={submit}
        />
      )}
    </>
  );
}
