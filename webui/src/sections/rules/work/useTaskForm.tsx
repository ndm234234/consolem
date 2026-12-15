import { useId, useMemo } from "react";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useDomainChoice, useDomains } from "../../../core/domain/domain";
import { pointerPath, type PlanRow } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useFieldError } from "../../../form/errorText";
import { Field } from "../../../form/Field";
import { ParamsForm } from "../../../form/ParamsForm";
import { asFields, entries, isReadOnly, solve, tabsOf, type Entry } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { launchFields } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import type { Section } from "../../../ui/Sections";
import { OUTCOMES } from "../model";
import type { NewTask } from "../view";
import { creatable } from "./create";
import { LaunchEditor } from "./LaunchEditor";
import { emptyChoices, useRowWords, useTaskUnits } from "./objects";
import { ofKind } from "./ofKind";
import { useCreateTask } from "./useCreateTask";

// Имя и код — первыми; остальное из этого форма рисует по-своему
const OWN = ["code", "paramsSchema", "timeoutSec", "outcomes"];
const isBlank = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
const codeOf = (properties: Readonly<Record<string, unknown>>) =>
  typeof properties["code"] === "string" ? properties["code"].trim() : "";

/** Из чего заводят задание: виды, прежние задания и домен. units — null, пока не прочитаны. */
export function useTaskStart() {
  const kinds = creatable(useSystem());
  const { units } = useTaskUnits();
  const domains = useDomains();
  const choice = useDomainChoice();
  return {
    kinds,
    units: domains.isLoading ? null : units,
    domainId: choice ?? units?.[0]?.domainId ?? domains.data?.[0]?.uid ?? "",
  };
}

export type TaskDraft = Omit<NewTask, "option" | "secrets">;
interface Props {
  task: TaskDraft;
  kinds: readonly UnitKind[];
  /** Что уже есть: код у каждого свой */
  units: readonly Unit[];
  onEdit: (next: Partial<TaskDraft>) => void;
}
/** Поля нового задания: и на его странице, и в окне поверх правила. */
export function useTaskForm({ task, kinds, units, onEdit }: Props) {
  const t = useT();
  const text = useText();
  const errorText = useFieldError();
  const fieldText = useFieldText();
  const domains = useDomains().data ?? [];
  const ids = { name: useId(), kind: useId(), domain: useId() };
  const name = task.name.trim();
  const { properties } = task;
  const code = codeOf(properties);
  const taken = code ? units.find((u) => codeOf(u.properties) === code) : undefined;
  const whole = useMemo(() => asFields(kinds.find((k) => k.kind === task.kind)?.schema), [kinds, task.kind]);
  const schema = solve(whole, properties);
  const has = (key: string) => schema.properties?.[key] !== undefined;

  const sent = Object.fromEntries(Object.entries(properties).filter(([key, v]) => has(key) && !isBlank(v)));
  if (code) sent["code"] = code;
  const rows = Object.entries(sent).map(([key, to]): PlanRow => ({ path: ["properties", key], from: undefined, to }));
  const { label, changes } = useRowWords(schema, rows);
  const { errors, clear, run } = useCreateTask(label);
  const edit = (next: Partial<TaskDraft>) => {
    clear();
    onEdit(next);
  };
  const setValue = (key: string, value: unknown) => edit({ properties: { ...properties, [key]: value } });
  const errorAt = (key: string) => {
    const found = errors.find((e) => pointerPath(e.field ?? "").includes(key));
    return found && errorText(found);
  };
  const required = entries(schema).filter(
    ([key, p]) => !OWN.includes(key) && schema.required?.includes(key) && !isReadOnly(p, true) && isBlank(sent[key]),
  );
  const domain = domains.find((d) => d.uid === task.domainId);

  const form = (fields: readonly Entry[]) => (
    <ParamsForm
      schema={{ ...schema, properties: Object.fromEntries(fields) }}
      values={{ ...properties }}
      errors={errors}
      domainId={task.domainId}
      onChange={(next) => {
        const kept = Object.fromEntries(fields.map(([key]) => [key, next[key]]));
        edit({ properties: { ...properties, ...kept } });
      }}
    />
  );
  const main: Entry[] = [];
  const groups: Section[] = [];
  for (const tab of tabsOf(entries(schema).filter(([key]) => !OWN.includes(key))))
    for (const group of tab.groups) {
      const groupTitle = text(group.label ?? undefined) || text(tab.label ?? undefined);
      if (!groupTitle) main.push(...group.fields);
      else
        groups.push({
          id: `${tab.id}:${group.label?.key ?? groupTitle}`,
          title: groupTitle,
          body: <div className="g g-form">{form(group.fields)}</div>,
        });
    }
  const { code: codeField, outcomes, timeoutSec, paramsSchema } = schema.properties ?? {};
  // Исходы — теми же словами, что на карточке задания
  const outcomeNames = Object.fromEntries(OUTCOMES.map((o) => [o, { text: t(`rules.outcome.${o}`) }]));
  const named = outcomes?.items
    ? { ...outcomes, items: { ...outcomes.items, "x-enum-labels": outcomeNames } }
    : outcomes;
  const nameError = errorAt("name");
  const codeError = taken ? t("work.codeTaken", { name: taken.name }) : errorAt("code");
  const timeout = properties["timeoutSec"];
  const fields = (
    <div className="g g-form">
      <div>
        <label htmlFor={ids.name}>{t("card.name")} *</label>
        <input
          id={ids.name}
          type="text"
          value={task.name}
          className={nameError === undefined ? undefined : "bad sf-bad"}
          aria-invalid={nameError !== undefined || undefined}
          onChange={(e) => edit({ name: e.target.value })}
        />
        {nameError !== undefined && (
          <div className="fld-err" role="alert">
            {nameError}
          </div>
        )}
      </div>
      {codeField && (
        <Field
          name="code"
          schema={codeField}
          value={properties["code"]}
          required
          error={codeError}
          hint={<small className="sub">{t("work.codeHint")}</small>}
          onChange={(v) => setValue("code", v)}
        />
      )}
      {kinds.length > 1 && (
        <div>
          <label htmlFor={ids.kind}>{t("card.kindField")}</label>
          <select id={ids.kind} value={task.kind} onChange={(e) => edit(ofKind(kinds, task, e.target.value))}>
            {kinds.map((k) => (
              <option key={k.kind} value={k.kind}>
                {text(k.label) || k.kind}
              </option>
            ))}
          </select>
        </div>
      )}
      {domains.length > 1 && (
        <div>
          <label htmlFor={ids.domain}>{t("domain.one")}</label>
          <select id={ids.domain} value={task.domainId} onChange={(e) => edit({ domainId: e.target.value })}>
            {domains.map((d) => (
              <option key={d.uid} value={d.uid}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {form(main)}
      {timeoutSec && (
        <MinutesField
          label={t("work.timeout")}
          value={typeof timeout === "number" ? timeout : null}
          placeholder={t("work.limitNone")}
          error={errorAt("timeoutSec")}
          onChange={(sec) => setValue("timeoutSec", sec ?? undefined)}
        />
      )}
      {named && (
        <Field
          name="outcomes"
          label={t("work.outcomesField")}
          schema={named}
          value={properties["outcomes"]}
          error={errorAt("outcomes")}
          hint={<small className="sub">{t("work.outcomesHint")}</small>}
          onChange={(v) => setValue("outcomes", v)}
        />
      )}
    </div>
  );
  const launch: Section | null = paramsSchema
    ? {
        id: "launch",
        title: t("work.paramsTitle"),
        sum: t("work.fields", { n: launchFields(properties["paramsSchema"]).length }),
        body: (
          <LaunchEditor
            value={properties["paramsSchema"]}
            error={errorAt("paramsSchema")}
            empty={t("work.paramsEmpty")}
            hint={t("work.paramsHint")}
            onChange={(v) => setValue("paramsSchema", v)}
          />
        ),
      }
    : null;
  return {
    fields,
    /** Прочие группы полей вида */
    groups,
    /** Параметры задания */
    launch,
    /** Строки плана */
    changes: [
      ...changes,
      ...(domains.length > 1 && domain ? [{ label: t("domain.one"), before: "—", after: domain.name }] : []),
    ],
    /** Чего не хватает */
    blocks: [
      ...(name ? [] : [t("work.need.name")]),
      ...(!has("code") || code ? [] : [t("work.need.code")]),
      ...(taken ? [t("work.codeTaken", { name: taken.name })] : []),
      ...required.map(([key, p]) => t("work.need.field", { name: fieldText.label(key, p) })),
      ...emptyChoices(sent["paramsSchema"]).map((f) => t("work.paramNoOptions", { name: f.title || f.code })),
    ],
    /** Что уйдёт на сервер */
    item: { kind: task.kind, name, parentId: null, domainId: task.domainId, properties: sent },
    run,
  };
}
