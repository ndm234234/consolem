import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useWord } from "../../../core/i18n/useWord";
import { isRecord } from "../../../core/draft/draft";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { unitQuery } from "../../../core/units/queries";
import type { RuleContent, RuleTarget, Unit } from "../../../core/api/gen/contract.schemas";
import { Switch } from "../../../form/Field";
import { asFields, typeOf, type FieldSchema } from "../../../form/schema";
import { takesRecords } from "../../../form/storage/archive";
import { camerasOf, keepArchive, namedUnits, sharedArchives } from "../archives";
import { actionFields, eventOf, systemKey } from "../catalog";
import { isBlank } from "../check/tools";
import { declaredFields, isNumeric, limitError, limitValues } from "../limits";
import { valuesForMap } from "../keepCamera";
import { FROM_EVENT, isScenario, isUnitStep, without } from "../model";
import { useLists, useReference } from "../queries";
import {
  dropHidden,
  isFromMic,
  NUMBERS,
  relayState,
  STEPS,
  withMicEnd,
  withRelayState,
  type RelayState,
  type StepField,
} from "../stepTable";
import { soundName, stepKey, type Action } from "../stepWords";
import { useUnitsOf } from "../useUnitsOf";
import { CameraArchive } from "./CameraArchive";
import { CheckFlag } from "./CheckFlag";
import { Choice, type ChoiceProps, type Option } from "./Choice";
import type { StepContext } from "./context";
import { EndEvents } from "./EndEvents";
import { HowLong } from "./HowLong";
import { MailVia } from "./MailVia";
import { PlaceField } from "./PlaceField";
import { ProgramPath } from "./ProgramPath";
import { RecipientSelect } from "./RecipientSelect";
import { RoleSelect } from "./RoleSelect";
import { TemplateField } from "./TemplateField";
import { TourField } from "./TourField";
import { UnitPick } from "./UnitPick";
import { UnitParams } from "./UnitParams";
import { useStepUnits, type StepUnits } from "./useStepUnits";
import "./stepForm.css";

type Values = Readonly<Record<string, unknown>>;
interface Props extends StepContext {
  step: Action;
  values: Values;
  /** Архив, который снял выбор других камер; пусто — не снимал */
  lost: string;
  onLost: (uid: string, next?: Readonly<Record<string, unknown>>) => void;
  onChange: (values: Record<string, unknown>) => void;
}
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** Чем отправляют: вид оповещателя шага */
const VIA: Readonly<Record<string, "email" | "sms">> = { "ntf.email": "email", "ntf.sms": "sms" };

/** Поля известного консоли шага — в одной строке с ним; полей много — каждое своей строкой. */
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
  const target = isUnitStep(step) ? step.target : null;
  const shown = (STEPS[key]?.fields ?? [])
    .filter((f) => !f.on || f.on(values))
    .filter((f) => !f.onTarget || f.onTarget(target) || values[f.id] !== undefined)
    .filter((f) => !f.optional || declared.has(f.id) || values[f.id] !== undefined);
  if (STEPS[key]?.rows) return <StepRows key={key} fields={shown} {...props} />;
  const fields = shown.map((f) => <StepInput key={f.id} field={f} {...props} />);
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

/** Поля строками: подпись слева, поле справа. Редкие — под «Ещё параметры»; раскрыто, если там уже что-то задано. */
function StepRows({ fields, ...props }: Props & { fields: readonly StepField[] }) {
  const { step, values } = props;
  const t = useT();
  const word = useWord();
  const key = stepKey(step);
  const more = fields.filter((f) => f.more);
  const filled = more.some((f) => !isBlank(values[f.id]));
  const [open, setOpen] = useState(filled);
  // «Отменить правку» вернула значение — человек его видит
  const [was, setWas] = useState(filled);
  if (was !== filled) {
    setWas(filled);
    if (filled) setOpen(true);
  }
  const lost = fields.find((f) => f.type === "unit" && props.words.gone(str(values[f.id])))?.id;
  const at = useRef<HTMLDivElement>(null);
  // Окно шага открыли, чтобы заменить удалённый объект: его поле может стоять под прокруткой
  useEffect(() => {
    const box = at.current;
    if (lost === undefined || !box?.closest("[role=dialog]")) return;
    // Окно ставит фокус в следующем кадре, показать поле — после него
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => box.scrollIntoView({ block: "center" }));
    });
    return () => cancelAnimationFrame(frame);
  }, [lost]);
  const via = VIA[key];
  const line = via && <MailVia kind={via} notifier={str(values["notifier"])} />;
  // Подпись галочки стоит при ней самой, у положения она одна на три числа
  const labelOf = (f: StepField) =>
    f.type === "check"
      ? ""
      : f.type === "place"
        ? t("rules.place.label")
        : word(`rules.param.${key}.${f.id}`, word(`rules.param.${f.id}`, f.id));
  const row = (f: StepField) => (
    <div className="un-row" key={f.id}>
      <span className="un-lb">{labelOf(f)}</span>
      <div className="un-ctl" ref={f.id === lost ? at : undefined}>
        <StepInput field={f} row {...props} />
        {f.id === "notifier" && line}
      </div>
    </div>
  );
  return (
    <div className="rl-f rl-params st-form">
      <div className="un-params">{fields.filter((f) => !f.more).map(row)}</div>
      {more.length > 0 && (
        <details className="er-adv" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>{t("rules.moreParams")}</summary>
          <div className="un-params">{more.map(row)}</div>
        </details>
      )}
      {!fields.some((f) => f.id === "notifier") && line}
    </div>
  );
}

interface InputProps extends Props {
  field: StepField;
  /** Подпись уже стоит слева от поля */
  row?: boolean;
}
function StepInput({ field, row = false, step, values, lost, onLost, onChange, ...ctx }: InputProps) {
  const { content, words, selfId, example, checks } = ctx;
  const t = useT();
  const word = useWord();
  const system = useSystem();
  const { kinds } = system;
  const reference = useReference();
  const { rules } = useLists();
  const key = stepKey(step);
  const { id } = field;
  const value = values[id];
  const name = word(`rules.param.${key}.${id}`, word(`rules.param.${id}`, id));
  const label = field.optional ? t("rules.optional", { label: name }) : name;
  // Пустой импульс — всё ещё импульс: проверка скажет «не заполнено», как в старой, а не включит реле насовсем.
  // Так и с минутами: стёртое число — не «без срока»
  const keepsEmpty = id === "pulseMs" || field.type === "howLong";
  const set = (v: unknown) => {
    // Другая команда — другие параметры: прежние уходят
    const rest = without(key === "unit" && id === "operation" ? without(values, "parameters") : values, id);
    const gone = v === undefined || (v === "" && !keepsEmpty);
    onChange(tidy(key, gone ? rest : { ...rest, [id]: v }));
  };
  const setArchive = (uid: string | undefined) => {
    onLost("");
    set(uid);
  };
  /** Другая камера или карта: чужой архив и положение на плане уходят вместе с ней */
  const setUnit = (uid: string | undefined, unit?: Unit) => {
    const next = uid ? { ...values, [id]: uid } : without(values, id);
    if (id !== "attachCameraId") {
      onChange(tidy(key, id === "mapId" ? valuesForMap(next, unit?.properties["mapType"]) : next));
      return;
    }
    const cameras = camerasOf(
      attachedTo(next, content),
      (x) => (x === unit?.uid ? unit : words.units.get(x)),
      (kind) => isOf(system, kind, "vms.camera/1"),
      true,
    );
    const kept = keepArchive(next, "attachArchive", cameras && sharedArchives(cameras));
    onLost(kept.lost, kept.values);
    onChange(tidy(key, kept.values));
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
  const declared = declaredFields(kinds, reference, step, isUnitStep(step) ? words.targetKind(step.target) : undefined);
  const schemaOf = (name: string) => declared.find(([x]) => x === name)?.[1];
  const limits = schemaOf(id);
  const hint = word(`rules.paramHint.${key}.${id}`, word(`rules.paramHint.${id}`, ""));
  // Подпись слева — в пустом поле её не повторяют
  const inside = row ? (field.optional ? t("rules.notRequired") : "") : label;
  const target = isUnitStep(step) ? step.target : null;
  // «Только у того, кто запустил»: правило запускает не человек — программы не увидит никто
  const nobody =
    // Событие запускает правило, только если его не держат для ручного запуска
    content.start === "event" && content.runMode !== "manual"
      ? t("rules.initiator.event")
      : content.start === "schedule"
        ? t("rules.initiator.schedule")
        : "";
  switch (field.type) {
    case "template":
      return (
        <TemplateField
          label={label}
          value={str(value)}
          example={example}
          checks={checks}
          content={content}
          words={words}
          action={key}
          placeholder={inside}
          onChange={set}
        />
      );
    case "unit": {
      const empty = word(`rules.paramEmpty.${key}.${id}`, word(`rules.paramEmpty.${id}`, "—"));
      const gone = words.gone(str(value));
      const pick = (
        <UnitPick
          label={name}
          schema={{ ...(field.ref && { "x-ref": field.ref }), ...limits }}
          value={str(value)}
          empty={empty}
          gone={gone}
          owners={field.owners ?? false}
          quiet={id === "notifier" && (key === "ntf.email" || key === "ntf.sms")}
          onChange={id === "attachArchive" ? setArchive : setUnit}
        />
      );
      if (id !== "attachArchive") return pick;
      return (
        <CameraArchive
          label={name}
          cameras={attachedTo(values, content)}
          strict
          watched
          value={str(value)}
          empty={empty}
          gone={gone}
          lost={lost}
          row={row}
          onChange={setArchive}
        >
          {pick}
        </CameraArchive>
      );
    }
    case "flag":
      return <FlagField label={name} hint={hint} on={value === true} onChange={(on) => set(on || undefined)} />;
    case "check":
      return (
        <CheckFlag
          label={name}
          hint={
            id === "randomCamera" && target?.include.length === 1 && !field.onTarget?.(target)
              ? t("rules.alarm.randomOne")
              : hint
          }
          warn={id === "executeOnInitiator" && value === true ? nobody : ""}
          on={value === true}
          onChange={(on) => set(on || undefined)}
        />
      );
    case "howLong":
      return <HowLong value={value} schema={limits} onChange={set} />;
    case "tour": {
      // Система может требовать обход и для «остановить»
      const required =
        isUnitStep(step) && actionFields(kinds, step.action, words.targetKind(target), values).required.includes(id);
      return (
        <TourField
          label={name}
          cameras={namedUnits(target, content)}
          any={values["command"] === "stop" && !required}
          value={str(value)}
          lost={lost}
          onChange={set}
        />
      );
    }
    case "path":
      return <ProgramPath label={name} hint={hint} value={str(value)} onChange={set} />;
    case "place":
      return <PlaceField values={values} schemaOf={schemaOf} onChange={(next) => onChange(tidy(key, next))} />;
    case "sound":
      return <SoundField label={name} target={target} value={str(value)} onChange={set} />;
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
          cameras={namedUnits(target, content)}
          value={str(value)}
          label={label}
          gone={words.gone(str(value))}
          lost={lost}
          row={row}
          onChange={setArchive}
        />
      );
    case "preset":
    case "operation":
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
    case "endEvents":
      return (
        <EndEvents
          value={value}
          until={values["duration"] === "endEvent"}
          sound={key === "play" ? (values["until"] === "timeOrEvent" ? "sooner" : "event") : undefined}
          words={words}
          onChange={set}
        />
      );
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
      const all = field.options ?? schema?.enum?.map(String) ?? field.fallback ?? [];
      const shown = all
        .filter((x) => id !== "duration" || x === value || !schema?.enum || schema.enum.includes(x))
        // Звук с микрофона сам не кончается
        .filter((x) => !(id === "until" && x === "file" && isFromMic(values)) || x === value);
      const ends = content.start === "event" && content.triggers.some((x) => eventOf(words.events, x)?.event.ends);
      const noEnd = id === "duration" && value !== "event" && !ends;
      const fallback = typeof schema?.default === "string" ? schema.default : "";
      const listed = shown.map((x): Option => [x, words.valueOf(step, id, x), noEnd && x === "event"]);
      // Чем остановить: само такое действие не кончится
      if (id === "until" && value === "stop")
        return (
          <>
            {choice(listed)}
            <div className="sub">{t("rules.play.stopHint")}</div>
          </>
        );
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
            row={row}
            schema={limits}
            value={str(value)}
            // Подсказка о повторе — про файл
            hint={key === "play" && isFromMic(values) ? "" : hint}
            onChange={set}
          />
        );
      return (
        <div className="rl-f">
          <input
            type="text"
            placeholder={inside}
            aria-label={label}
            title={row ? undefined : label}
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

interface FlagProps {
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
}
/** Переключатель в своей строке, пояснение — под ним. */
function FlagField({ label, hint, on, onChange }: FlagProps) {
  const id = useId();
  return (
    <>
      <span className="st-flag">
        <span id={id} hidden>
          {label}
        </span>
        <Switch on={on} labelId={id} noteId={`${id}hint`} onChange={() => onChange(!on)} />
      </span>
      {hint && (
        <div className="sub" id={`${id}hint`}>
          {hint}
        </div>
      )}
    </>
  );
}

interface SoundProps {
  label: string;
  target: RuleTarget | null;
  value: string;
  onChange: (v: unknown) => void;
}
/** Файлы динамика: их добавляют на его карточке. Динамик не один или файлов у него нет — путь вписывают. */
function SoundField({ label, target, value, onChange }: SoundProps) {
  const t = useT();
  const go = useNav((s) => s.go);
  const own = useOnlyUnit(target);
  const files = (Array.isArray(own?.["audioFiles"]) ? own["audioFiles"] : []).filter(isRecord).map((f): Option => {
    const path = str(f["path"]);
    return [path, str(f["name"]) || soundName(path)];
  });
  const uid = target?.include[0]?.uid;
  if (files.length)
    return (
      <Choice
        label={label}
        value={value}
        options={[
          ["", t("rules.pick")],
          ...files,
          // Файл убрали из списка динамика, а правило его помнит
          ...(value && !files.some(([path]) => path === value) ? [[value, soundName(value)] as const] : []),
        ]}
        onChange={onChange}
      />
    );
  return (
    <>
      <div className="rl-f">
        <input
          type="text"
          placeholder={t("rules.sound.path")}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      {own && uid && (
        <div className="sub">
          {t("rules.sound.none")}{" "}
          <button type="button" className="lk" onClick={() => go({ app: "hw", node: uid, tab: "gen" }, { link: true })}>
            {t("rules.sound.open")}
          </button>
        </div>
      )}
    </>
  );
}

interface LimitedProps {
  label: string;
  /** Подпись стоит слева: пределы — в подсказке под полем */
  row?: boolean;
  schema: FieldSchema;
  value: string;
  /** Что будет, если поле заполнить: там, где подписи мало */
  hint?: string;
  onChange: (v: unknown) => void;
}
/** Число с пределами системы: верхний назван в подписи, ошибка — под полем. */
function LimitedNumber({ label, row = false, schema, value, hint: own, onChange }: LimitedProps) {
  const t = useT();
  const id = useId();
  const code = limitError(schema, value);
  const limits = limitValues(schema);
  const { minimum, maximum } = schema;
  const range = row && minimum !== undefined && maximum !== undefined ? t("rules.limit.hint", limits) : "";
  const hint = [own, range].filter(Boolean).join(" ");
  return (
    <div className="rl-fn">
      <span className="rl-lb" id={id} hidden={row}>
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
  const rest = key === "play" ? withMicEnd(dropHidden(key, v)) : dropHidden(key, v);
  return key === "replicate" && rest["period"] === "last" && rest["minutes"] === undefined
    ? { ...rest, minutes: 10 }
    : rest;
}

/** Значение в середине фразы: «Важность: тревога» */
const lower = (v: string) => v.charAt(0).toLowerCase() + v.slice(1);
/** Свойства объекта, когда он в цели один. */
function useOnlyUnit(target: RuleTarget | null): Values | undefined {
  const only = target?.include.length === 1 && !target.include[0]?.area ? target.include[0]?.uid : undefined;
  const { data } = useQuery({ ...unitQuery(only ?? ""), enabled: only !== undefined });
  return only === undefined ? undefined : data?.properties;
}
/** Камера вложения: выбранная, а без неё — камеры событий правила. */
const attachedTo = (values: Values, content: RuleContent) =>
  values["attachCameraId"] ? [str(values["attachCameraId"])] : namedUnits(FROM_EVENT, content);

interface ArchiveProps extends Omit<ChoiceProps, "options" | "onChange"> {
  onChange: (uid: string | undefined) => void;
  step: string;
  cameras: readonly string[];
  gone: boolean;
  lost: string;
  row: boolean;
}
/** Архив записи: у «Проверить архив» камеры не известны — только основная запись, у остальных — любое хранилище. */
function ArchiveSelect({ step, cameras, gone, lost, row, ...props }: ArchiveProps) {
  const t = useT();
  const empty = t(step === "scan" ? "rules.arch.main" : step === "replicate" ? "rules.arch.replica" : "rules.arch.own");
  return (
    <CameraArchive {...props} cameras={cameras} empty={empty} gone={gone} lost={lost} row={row}>
      {step !== "scan" && <AnyArchive empty={empty} {...props} />}
    </CameraArchive>
  );
}
/** Любое хранилище, куда идёт запись. */
function AnyArchive({ empty, ...props }: Omit<ChoiceProps, "options"> & { empty: string }) {
  const system = useSystem();
  const units = useUnitsOf({ implements: ["vms.archive/1"] }).units.filter(
    (a) => takesRecords(system, a) || a.uid === props.value,
  );
  const unknown: Option[] =
    props.value && !units.some((u) => u.uid === props.value) ? [[props.value, props.value]] : [];
  return <Choice {...props} options={[["", empty], ...units.map((u): Option => [u.uid, u.name]), ...unknown]} />;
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
