import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useWord } from "../../../core/i18n/useWord";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitQuery } from "../../../core/units/queries";
import { unitsByIds } from "../../../core/units/lists";
import type { RuleContent, RuleTarget } from "../../../core/api/gen/contract.schemas";
import { useNames } from "../../../form/RefField";
import { asFields, typeOf, type FieldSchema } from "../../../form/schema";
import { takesRecords } from "../../../form/storage/archive";
import { namedUnits, sharedArchives } from "../archives";
import { actionFields, eventOf, systemKey } from "../catalog";
import { declaredFields, isNumeric, limitError, limitValues } from "../limits";
import { isScenario, isUnitStep, without } from "../model";
import { useLists, useReference } from "../queries";
import { dropHidden, NUMBERS, relayState, STEPS, withRelayState, type RelayState, type StepField } from "../stepTable";
import { stepKey, type Action } from "../stepWords";
import { useUnitsOf } from "../useUnitsOf";
import type { StepContext } from "./context";
import { EndEvents } from "./EndEvents";
import { RecipientSelect } from "./RecipientSelect";
import { RoleSelect } from "./RoleSelect";
import { TemplateField } from "./TemplateField";
import { UnitParams } from "./UnitParams";
import { useStepUnits, type StepUnits } from "./useStepUnits";

type Values = Readonly<Record<string, unknown>>;
interface Props extends StepContext {
  step: Action;
  values: Values;
  onChange: (values: Record<string, unknown>) => void;
}
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** Поля известного консоли шага — в одной строке с ним. */
export function StepParams(props: Props) {
  const { step, values } = props;
  const { kinds } = useSystem();
  const reference = useReference();
  const key = stepKey(step);
  // Необязательного поля, которого система не объявила, нет и в форме
  const declared = new Set(
    isUnitStep(step)
      ? actionFields(kinds, step.action, undefined, values).fields.map(([id]) => id)
      : reference?.ruleActions.find((a) => systemKey(a) === key)?.fields.map((f) => f.id),
  );
  const fields = (STEPS[key]?.fields ?? [])
    .filter((f) => !f.on || f.on(values))
    .filter((f) => !f.optional || declared.has(f.id) || values[f.id] !== undefined)
    .map((f) => <StepInput key={f.id} field={f} {...props} />);
  // Команда единицы: под списком команд — параметры выбранной команды (прототип 177, F251)
  return key === "unit" && isUnitStep(step) ? (
    <>
      {fields}
      <UnitParams step={step} values={values} words={props.words} content={props.content} onChange={props.onChange} />
    </>
  ) : (
    fields
  );
}

function StepInput({ field, step, values, onChange, ...ctx }: Props & { field: StepField }) {
  const { content, words, selfId, example, checks } = ctx;
  const t = useT();
  const word = useWord();
  const { kinds } = useSystem();
  const reference = useReference();
  const { rules } = useLists();
  const key = stepKey(step);
  const { id } = field;
  const value = values[id];
  const name = word(`rules.param.${key}.${id}`, word(`rules.param.${id}`, id));
  const label = field.optional ? t("rules.optional", { label: name }) : name;
  // Пустой импульс — всё ещё импульс: проверка скажет «не заполнено», как в старой, а не включит реле насовсем
  const keepsEmpty = id === "pulseMs";
  const set = (v: unknown) => {
    // Другая команда — другие параметры: прежние уходят
    const rest = without(key === "unit" && id === "operation" ? without(values, "parameters") : values, id);
    const gone = v === undefined || (v === "" && !keepsEmpty);
    onChange(tidy(key, gone ? rest : { ...rest, [id]: v }));
  };
  const choice = (options: readonly Option[], pickFirst = !field.optional && !value) => (
    <Choice
      label={name}
      value={str(value)}
      options={pickFirst ? [["", t("rules.pick")], ...options] : options}
      onChange={set}
    />
  );
  // Единицы шага «Команда единицы»: их общие команды — список «Команда»
  const stepUnits = useStepUnits(isUnitStep(step) && step.action === "unit" ? step : null, content, words);
  const limits = declaredFields(
    kinds,
    reference,
    step,
    isUnitStep(step) ? words.targetKind(step.target) : undefined,
  ).find(([x]) => x === id)?.[1];
  switch (field.type) {
    case "template":
      return <TemplateField label={label} value={str(value)} example={example} checks={checks} onChange={set} />;
    case "recipient":
      return <RecipientSelect label={name} value={str(value)} onChange={set} />;
    case "role":
      return <RoleSelect label={name} value={str(value) || null} empty={t("rules.pick")} onChange={set} />;
    case "rule":
      return choice(
        [
          ["", t("rules.pick")],
          // Сценарий запускает только задача. Уже выбранный виден: о нём скажет проверка
          ...rules
            .filter((r) => r.id !== selfId && (!isScenario(r) || r.id === value))
            .map((r): Option => [r.id, r.name]),
        ],
        false,
      );
    case "archive":
      return (
        <ArchiveSelect
          step={key}
          target={isUnitStep(step) ? step.target : null}
          content={content}
          value={str(value)}
          label={label}
          onChange={set}
        />
      );
    case "preset":
    case "operation": {
      const target = isUnitStep(step) ? step.target : null;
      return (
        <UnitOptions
          id={field.type}
          label={label}
          target={target}
          units={stepUnits}
          fromEvent={target?.fromEvent === true}
          schema={limits}
          value={str(value)}
          onChange={set}
        />
      );
    }
    case "endEvents":
      return <EndEvents value={value} until={values["duration"] === "endEvent"} words={words} onChange={set} />;
    case "relay":
      return (
        <Choice
          label={name}
          value={relayState(values)}
          options={(["pulse", "on", "off"] as const).map((x): Option => [x, t(`rules.value.state.${x}`)])}
          onChange={(v) => onChange(withRelayState(values, v as RelayState))}
        />
      );
    case "enum":
    case "detector": {
      const schema = isUnitStep(step)
        ? actionFields(kinds, step.action, undefined, values).fields.find(([x]) => x === id)?.[1]
        : asFields(
            reference?.ruleActions.find((a) => systemKey(a) === key)?.fields.find((f) => f.id === id)?.schema ?? {},
          );
      const all = field.options ?? schema?.enum?.map(String) ?? [];
      const shown = all.filter((x) => id !== "duration" || x === value || !schema?.enum || schema.enum.includes(x));
      const ends = content.start === "event" && content.triggers.some((x) => eventOf(words.events, x)?.event.ends);
      const noEnd = id === "duration" && value !== "event" && !ends;
      const fallback = typeof schema?.default === "string" ? schema.default : "";
      const listed = shown.map((x): Option => [x, words.valueOf(step, id, x), noEnd && x === "event"]);
      // Важность записи в журнал: нет значения — сервер ставит обычную (прототип 177)
      return choice(
        key === "journal.write" && id === "level"
          ? [
              [
                "",
                fallback
                  ? t("rules.journal.levelDefault", { name: lower(words.valueOf(step, id, fallback)) })
                  : t("rules.journal.levelDefaultNone"),
              ],
              ...listed.map(([x, name, off]): Option => [
                x,
                t("rules.journal.levelOption", { name: lower(typeof name === "string" ? name : x) }),
                off === true,
              ]),
            ]
          : listed,
      );
    }
    default:
      if (isNumeric(limits) && (limits.minimum !== undefined || limits.maximum !== undefined))
        return (
          <LimitedNumber
            label={label}
            schema={limits}
            value={str(value)}
            hint={word(`rules.paramHint.${key}.${id}`, "")}
            onChange={set}
          />
        );
      return (
        <div className="rl-f">
          <input
            type="text"
            placeholder={label}
            aria-label={label}
            title={label}
            value={str(value)}
            onChange={(e) => {
              const typed = e.target.value;
              set(NUMBERS.has(id) && typed.trim() !== "" && !Number.isNaN(Number(typed)) ? Number(typed) : typed);
            }}
          />
        </div>
      );
  }
}

interface LimitedProps {
  label: string;
  schema: FieldSchema;
  value: string;
  /** Что будет, если поле заполнить: там, где подписи мало */
  hint?: string;
  onChange: (v: unknown) => void;
}
/** Число с пределами системы: верхний назван в подписи, ошибка — под полем. */
function LimitedNumber({ label, schema, value, hint, onChange }: LimitedProps) {
  const t = useT();
  const id = useId();
  const code = limitError(schema, value);
  const limits = limitValues(schema);
  const { minimum, maximum } = schema;
  return (
    <div className="rl-fn">
      <span className="rl-lb" id={id}>
        {maximum === undefined
          ? label
          : t(minimum === undefined ? "rules.limit.most" : "rules.limit.between", { label, ...limits })}
      </span>
      <input
        type="number"
        aria-labelledby={id}
        step={typeOf(schema) === "integer" ? 1 : "any"}
        min={minimum}
        max={maximum}
        aria-invalid={code ? true : undefined}
        aria-describedby={[code && `${id}err`, hint && `${id}hint`].filter(Boolean).join(" ") || undefined}
        value={value}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
      />
      {code && (
        <div className="sub rl-err" role="alert" id={`${id}err`}>
          {t(`rules.mf.err.${code}`, limits)}
        </div>
      )}
      {hint && (
        <div className="sub rl-hint" id={`${id}hint`}>
          {hint}
        </div>
      )}
    </div>
  );
}

/** Поля, которых у выбранного вида записи или репликации нет, на сервер не уходят. */
/** После правки — без полей, которые она скрыла: скрытое значение система не примет, а исправить его негде. */
function tidy(key: string, v: Values): Record<string, unknown> {
  const rest = dropHidden(key, v);
  return key === "replicate" && rest["period"] === "last" && rest["minutes"] === undefined
    ? { ...rest, minutes: 10 }
    : rest;
}

/** Значение в середине фразы: «Важность: тревога» */
const lower = (v: string) => v.charAt(0).toLowerCase() + v.slice(1);
type Option = readonly [id: string, label: ReactNode, disabled?: boolean];
interface ChoiceProps {
  label: string;
  value: string;
  options: readonly Option[];
  onChange: (value: string) => void;
}
function Choice({ label, value, options, onChange }: ChoiceProps) {
  return (
    <div className="rl-f">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, text, disabled]) => (
          <option key={id} value={id} disabled={disabled}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Свойства объекта, когда он в цели один. */
function useOnlyUnit(target: RuleTarget | null): Values | undefined {
  const only = target?.include.length === 1 && !target.include[0]?.area ? target.include[0]?.uid : undefined;
  const { data } = useQuery({ ...unitQuery(only ?? ""), enabled: only !== undefined });
  return only === undefined ? undefined : data?.properties;
}
interface ArchiveProps extends Omit<ChoiceProps, "options"> {
  step: string;
  target: RuleTarget | null;
  content: RuleContent;
}
function ArchiveSelect({ step, target, content, ...props }: ArchiveProps) {
  return step === "scan" ? (
    <WrittenSelect cameras={namedUnits(target, content)} {...props} />
  ) : (
    <AnyArchive step={step} {...props} />
  );
}
/** Что проверить: основная запись или другой архив камеры; камер несколько — архив, куда пишут все. */
function WrittenSelect({
  cameras,
  ...props
}: Omit<ArchiveProps, "step" | "target" | "content"> & { cameras: string[] }) {
  const t = useT();
  const system = useSystem();
  const { data } = useQuery({
    queryKey: ["units", "archivesOf", cameras],
    enabled: cameras.length > 0,
    queryFn: () => unitsByIds(cameras, system.limits.idsMax),
  });
  // Датчик из другого события правила проверку не получит: сервер берёт только камеры
  const own = sharedArchives((data ?? []).filter((u) => isOf(system, u.kind, "vms.camera/1")).map((u) => u.properties));
  // Уже выбранный виден и после смены камеры
  const ids = [...new Set(props.value ? [...own, props.value] : own)];
  const names = useNames(ids);
  const options = ids.map((id): Option => [id, names.get(id) ?? id]);
  return <Choice {...props} options={[["", t("rules.arch.main")], ...options]} />;
}
/** Куда писать: у записи по умолчанию — свой архив камеры. */
function AnyArchive({ step, ...props }: Omit<ArchiveProps, "target" | "content">) {
  const t = useT();
  const system = useSystem();
  const units = useUnitsOf({ implements: ["vms.archive/1"] }).units.filter(
    (a) => takesRecords(system, a) || a.uid === props.value,
  );
  const own = t(step === "replicate" ? "rules.arch.replica" : "rules.arch.own");
  const unknown: Option[] =
    props.value && !units.some((u) => u.uid === props.value) ? [[props.value, props.value]] : [];
  return <Choice {...props} options={[["", own], ...units.map((u): Option => [u.uid, u.name]), ...unknown]} />;
}

interface OfUnitProps extends Omit<ChoiceProps, "options" | "onChange"> {
  id: "preset" | "operation";
  target: RuleTarget | null;
  /** Единицы шага: у «Команды единицы» команды — общие у всех */
  units: StepUnits;
  /** Цель — «Устройство из события» */
  fromEvent: boolean;
  schema: FieldSchema | undefined;
  onChange: (v: unknown) => void;
}
/** Что умеет сама цель: её пресеты или команды. Цель не одна — значение набирают. */
function UnitOptions({ id, target, units, fromEvent, schema, ...props }: OfUnitProps) {
  const t = useT();
  const word = useWord();
  const own = useOnlyUnit(target);
  const options =
    id === "preset"
      ? presetOptions(own)
      : commonOperations(units.units ?? (own ? [{ properties: own }] : [])).map((x): Option => [
          x,
          word(`unit.op.${x}`, x),
        ]);
  const numeric = isNumeric(schema);
  if (options.length)
    return (
      <Choice
        {...props}
        options={props.value ? options : [["", t("rules.pick")], ...options]}
        // Номер пресета система ждёт числом, а список отдаёт строку
        onChange={(v) => props.onChange(numeric && v !== "" ? Number(v) : v)}
      />
    );
  if (numeric) return <LimitedNumber {...props} schema={schema} />;
  return (
    <>
      <div className="rl-f">
        <input
          type="text"
          placeholder={props.label}
          aria-label={props.label}
          title={props.label}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      </div>
      {id === "operation" && fromEvent && units.none && (
        <div className="sub rl-cond-sub">{t("rules.unit.pickInEvent")}</div>
      )}
    </>
  );
}
/** Команды, которые есть у каждой из единиц. */
const commonOperations = (units: readonly { properties: Values }[]): string[] => {
  const [first, ...rest] = units.map((u) => strings(u.properties["operations"]));
  return (first ?? []).filter((x) => rest.every((list) => list.includes(x)));
};
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
interface Preset {
  n: number;
  name?: string;
}
function presetOptions(own: Values | undefined): Option[] {
  const list = Array.isArray(own?.["presets"]) ? (own["presets"] as Preset[]) : [];
  const max = own?.["presetMax"];
  const numbers = typeof max === "number" ? Array.from({ length: max }, (_, i) => i + 1) : list.map((p) => p.n);
  return numbers.map((n) => {
    const name = list.find((p) => p.n === n)?.name;
    return [String(n), name ? `${n} · ${name}` : String(n)];
  });
}
