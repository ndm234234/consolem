import { useId } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useWord } from "../../../core/i18n/useWord";
import { Field } from "../../../form/Field";
import { BrowseAnyServer } from "../../../form/files/AskServer";
import { BrowseButton } from "../../../form/files/BrowseButton";
import type { Entry, FieldSchema } from "../../../form/schema";
import { isNumeric, limitError, limitValues } from "../limits";
import { useNamed } from "../words";
import { ScheduleSelect } from "../schedule/ScheduleSelect";
import type { RuleTarget } from "../../../core/api/gen/contract.schemas";
import { ScriptField } from "../scripts/ScriptField";
import { targetServers } from "../scripts/targetServers";
import { namedUnits } from "../archives";
import { CameraArchive } from "./CameraArchive";
import type { StepContext } from "./context";
import { EndEvents } from "./EndEvents";
import { TemplateField } from "./TemplateField";
import { UnitPick } from "./UnitPick";

interface GridProps extends Omit<StepContext, "selfId"> {
  /** Код действия */
  action: string;
  fields: readonly Entry[];
  required: readonly string[];
  values: Readonly<Record<string, unknown>>;
  /** Цель действия: «Обзор…» и список скриптов берут сервер из неё */
  target?: RuleTarget | null;
  /** Архив, который снял выбор других камер */
  lost?: string;
  onLost?: (uid: string) => void;
  onChange: (values: Record<string, unknown>) => void;
  /** Действие только что заменили подсказкой: фокус — в поле скрипта */
  focused?: boolean;
}
/** Поле экспорта, которое нужно только при своём значении «До какого момента» */
const EXPORT_UNTIL: Readonly<Record<string, string>> = {
  beforeSec: "time",
  afterSec: "time",
  scheduleId: "schedule",
  endEvents: "endEvent",
};
const isShown = (action: string, name: string, values: Readonly<Record<string, unknown>>) =>
  action !== "export" || !EXPORT_UNTIL[name] || EXPORT_UNTIL[name] === (values["until"] ?? "time");
/** Параметры команды, которую консоль не знает: форма по её описанию. */
export function ParamGrid({
  fields,
  required,
  values,
  action,
  target = null,
  lost = "",
  onLost,
  onChange,
  focused = false,
  ...ctx
}: GridProps) {
  const { words, content } = ctx;
  const id = useId();
  const word = useWord();
  const label = useText();
  const named = useNamed();
  const t = useT();
  const servers = targetServers(target, words);
  if (!fields.length) return null;
  // Поля, которые новый выбор убрал с формы, уходят и из шага
  const set = (name: string, value: unknown) => {
    const next = { ...values, [name]: value };
    onChange(
      Object.fromEntries(
        Object.entries(next).filter(([x, v]) => v !== undefined && v !== null && isShown(action, x, next)),
      ),
    );
  };
  return (
    <div className="rl-f rl-params">
      <div className="g">
        {fields.map(([name, raw]) => {
          if (!isShown(action, name, values)) return null;
          const schema = named(name, raw);
          const need = required.includes(name);
          if (name === "scheduleId")
            return (
              <div key={name}>
                <label>{t("rules.cond.time")}</label>
                <ScheduleSelect
                  label={t("rules.cond.time")}
                  value={text(values[name])}
                  onChange={(v) => set(name, v)}
                />
              </div>
            );
          if (name === "endEvents")
            return <EndEvents key={name} value={values[name]} words={words} until onChange={(v) => set(name, v)} />;
          if (action === "script" && name === "script")
            return (
              <ScriptField
                key={name}
                servers={servers}
                schema={schema}
                value={text(values[name])}
                onChange={(v) => set(name, v)}
                focused={focused}
              />
            );
          if (schema.format === "server-file" || schema.format === "server-folder")
            return (
              <PathField
                key={name}
                schema={schema}
                server={servers?.length === 1 ? servers[0] : undefined}
                value={text(values[name])}
                onChange={(v) => set(name, v)}
              />
            );
          if (schema["x-template"])
            return (
              <div key={name} className="st-wide">
                <label>{label(schema["x-label"])}</label>
                <TemplateField
                  label={label(schema["x-label"])}
                  placeholder=""
                  value={text(values[name])}
                  action={action}
                  file={name === "fileName"}
                  onChange={(v) => set(name, v || undefined)}
                  {...ctx}
                />
              </div>
            );
          // Объект: что будет без выбора и что выбранного больше нет — словами
          const empty = word(`rules.paramEmpty.${action}.${name}`, "");
          if (schema["x-ref"] && empty) {
            const picked = {
              label: label(schema["x-label"]),
              value: text(values[name]),
              empty,
              gone: words.gone(text(values[name])),
            };
            const pick = (
              <UnitPick
                {...picked}
                id={`${id}${name}`}
                schema={schema}
                onChange={(v) => {
                  if (name === "archive") onLost?.("");
                  set(name, v);
                }}
              />
            );
            return (
              <div key={name}>
                <label htmlFor={`${id}${name}`}>{picked.label}</label>
                {action === "export" && name === "archive" ? (
                  <CameraArchive
                    {...picked}
                    id={`${id}${name}`}
                    cameras={namedUnits(target, content)}
                    lost={lost}
                    row
                    watched
                    onChange={(v) => {
                      onLost?.("");
                      set(name, v);
                    }}
                  >
                    {pick}
                  </CameraArchive>
                ) : (
                  pick
                )}
              </div>
            );
          }
          const code = limitError(schema, values[name]);
          const limits = limitValues(schema);
          return (
            <Field
              key={name}
              name={name}
              schema={schema}
              value={values[name]}
              required={need}
              error={code ? t(`rules.mf.err.${code}`, limits) : undefined}
              hint={
                !code && isNumeric(schema) && schema.maximum !== undefined ? (
                  <small className="sub">
                    {t(schema.minimum === undefined ? "rules.limit.hintMost" : "rules.limit.hint", limits)}
                  </small>
                ) : undefined
              }
              readOnly={schema.readOnly ?? false}
              onChange={(v) => set(name, v)}
            />
          );
        })}
      </div>
    </div>
  );
}
/** Путь на сервере. Сервер в действии один — «Обзор…» открывает его; нет или их несколько — сервер спросит окно. */
function PathField(props: {
  schema: FieldSchema;
  server: string | undefined;
  value: string;
  onChange: (v: string | undefined) => void;
}) {
  const id = useId();
  const text = useText();
  const { schema, server, value, onChange } = props;
  const files = {
    mode: schema.format === "server-file" ? ("file" as const) : ("folder" as const),
    start: value,
    onPick: (picked: string) => onChange(picked),
  };
  return (
    <div>
      <label htmlFor={id}>{text(schema["x-label"])}</label>
      <div className="gb-in">
        <input id={id} value={value} onChange={(e) => onChange(e.target.value || undefined)} />
        {server === undefined ? (
          <BrowseAnyServer {...files} />
        ) : (
          <BrowseButton {...files} source={{ serverId: server }} />
        )}
      </div>
    </div>
  );
}
const text = (v: unknown) => (typeof v === "string" ? v : "");
