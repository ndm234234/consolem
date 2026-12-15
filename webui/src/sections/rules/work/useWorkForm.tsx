import { useId, useMemo } from "react";
import type { Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useDomainChoice, useDomains } from "../../../core/domain/domain";
import { pointerPath, type PlanRow } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { NewWorkKind } from "../../../core/nav/rulesPage";
import { useFieldError } from "../../../form/errorText";
import { Field } from "../../../form/Field";
import { ParamsForm } from "../../../form/ParamsForm";
import { asFields, entries, isReadOnly, solve, tabsOf, type Entry } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { launchFields } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import type { Section } from "../../../ui/Sections";
import type { NewWork } from "../view";
import { creatable } from "./create";
import { OUTCOMES } from "./flow";
import { LaunchEditor } from "./LaunchFields";
import { emptyChoices, PROFILE, useRowWords, useUnitsOf } from "./objects";
import { ofKind } from "./ofKind";
import { useCreateWork } from "./useCreateWork";

// Имя и код — первыми; ход ставит сам сервер; остальное из этого форма рисует по-своему
export const OWN = ["code", "scenarioId", "paramsSchema", "timeoutSec", "outcomes"];
const isBlank = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
const codeOf = (properties: Readonly<Record<string, unknown>>) =>
  typeof properties["code"] === "string" ? properties["code"].trim() : "";

/** Из чего заводят сценарий или задание: виды, прежние объекты и домен. units — null, пока не прочитаны. */
export function useWorkStart(what: NewWorkKind) {
  const kinds = creatable(useSystem(), what);
  const { units } = useUnitsOf(PROFILE[what]);
  const domains = useDomains();
  const choice = useDomainChoice();
  return {
    kinds,
    units: domains.isLoading ? null : (units ?? null),
    domainId: choice ?? units?.[0]?.domainId ?? domains.data?.[0]?.uid ?? "",
  };
}

export type WorkDraft = Omit<NewWork, "option" | "content" | "secrets">;
interface Props<T extends WorkDraft> {
  what: NewWorkKind;
  work: T;
  kinds: readonly UnitKind[];
  /** Что уже есть: код у каждого свой */
  units: readonly Unit[];
  onEdit: (next: Partial<T>) => void;
}
/** Поля нового сценария или задания: и на его странице, и в окне поверх хода. */
export function useWorkForm<T extends WorkDraft>({ what, work, kinds, units, onEdit }: Props<T>) {
  const t = useT();
  const text = useText();
  const errorText = useFieldError();
  const fieldText = useFieldText();
  const domains = useDomains().data ?? [];
  const ids = { name: useId(), kind: useId(), domain: useId() };
  const isScenario = what === "scenario";
  const name = work.name.trim();
  const { properties } = work;
  const code = codeOf(properties);
  const taken = code ? units.find((u) => codeOf(u.properties) === code) : undefined;
  const whole = useMemo(() => asFields(kinds.find((k) => k.kind === work.kind)?.schema), [kinds, work.kind]);
  const schema = solve(whole, properties);
  const has = (key: string) => schema.properties?.[key] !== undefined;

  const sent = Object.fromEntries(
    Object.entries(properties).filter(([key, v]) => has(key) && key !== "scenarioId" && !isBlank(v)),
  );
  if (code) sent["code"] = code;
  const rows = Object.entries(sent).map(([key, to]): PlanRow => ({ path: ["properties", key], from: undefined, to }));
  const { label, changes } = useRowWords(schema, rows, what);
  const { errors, error, clear, run } = useCreateWork(label);
  const edit = (next: Partial<WorkDraft>) => {
    clear();
    onEdit(next as Partial<T>);
  };
  const setValue = (key: string, value: unknown) => edit({ properties: { ...properties, [key]: value } });
  const errorAt = (key: string) => {
    const found = errors.find((e) => pointerPath(e.field ?? "").includes(key));
    return found && errorText(found);
  };
  const required = entries(schema).filter(
    ([key, p]) => !OWN.includes(key) && schema.required?.includes(key) && !isReadOnly(p, true) && isBlank(sent[key]),
  );
  const domain = domains.find((d) => d.uid === work.domainId);

  const form = (fields: readonly Entry[]) => (
    <ParamsForm
      schema={{ ...schema, properties: Object.fromEntries(fields) }}
      values={{ ...properties }}
      errors={errors}
      domainId={work.domainId}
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
  // Исходы — теми же словами, что в ходе сценария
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
          value={work.name}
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
          <select id={ids.kind} value={work.kind} onChange={(e) => edit(ofKind(kinds, work, e.target.value))}>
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
          <select id={ids.domain} value={work.domainId} onChange={(e) => edit({ domainId: e.target.value })}>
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
        title: t(isScenario ? "work.launch" : "work.paramsTitle"),
        sum: t("work.fields", { n: launchFields(properties["paramsSchema"]).length }),
        body: (
          <LaunchEditor
            value={properties["paramsSchema"]}
            error={errorAt("paramsSchema")}
            empty={t(isScenario ? "work.launch.empty" : "work.paramsEmpty")}
            hint={t(isScenario ? "work.launch.hint" : "work.paramsHint")}
            onChange={(v) => setValue("paramsSchema", v)}
          />
        ),
      }
    : null;
  return {
    fields,
    /** Прочие группы полей вида */
    groups,
    /** Поля запуска сценария или параметры задания */
    launch,
    /** Строки плана */
    changes: [
      ...changes,
      ...(domains.length > 1 && domain ? [{ label: t("domain.one"), before: "—", after: domain.name }] : []),
    ],
    /** Чего не хватает */
    blocks: {
      fields: [
        ...(name ? [] : [t("work.need.name")]),
        ...(!has("code") || code ? [] : [t("work.need.code")]),
        ...(taken ? [t("work.codeTaken", { name: taken.name })] : []),
        ...required.map(([key, p]) => t("work.need.field", { name: fieldText.label(key, p) })),
      ],
      launch: emptyChoices(sent["paramsSchema"]).map((f) =>
        t(isScenario ? "work.launch.noOptions" : "work.paramNoOptions", { name: f.title || f.code }),
      ),
    },
    error,
    clear,
    /** Что уйдёт на сервер */
    item: { kind: work.kind, name, parentId: null, domainId: work.domainId, properties: sent },
    run,
  };
}
