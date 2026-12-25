import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { isRecord, same } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import type { MessageKey } from "../../../core/i18n/languages";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import type { FieldSchema } from "../../schema";
import { useFieldText } from "../../useFieldText";
import type { Settings } from "../family";
import { Help, NumberRow, RangeRow, Section, SegRow, SwitchRow } from "../rows";
import "./pipeline.css";
import {
  entryOf,
  missingOf,
  nameEngine,
  numberAt,
  pipelineOf,
  promptsOf,
  quoted,
  textAt,
  valueAt,
  withField,
  withVerify,
  without,
  type PipeErrors,
  type PipeField,
  type Pipeline,
} from "./pipeline";

const CYRILLIC = /[а-яё]/i;

interface Props {
  settings: Settings;
  /** Схема детектора: пределы полей и движки, которые объявила система */
  schema: FieldSchema;
  /** pipeline на сервере; у нового детектора его нет */
  saved: unknown;
  /** Отказы сервера по полям */
  errors: PipeErrors;
  /** Раздел зоны окна; в мастере зону рисуют на кадре рядом */
  zones?: ReactNode;
  /** В мастере зона у каждой камеры своя: здесь — есть ли она у камеры на экране */
  zoned?: boolean;
}
/** Настройки составного детектора: что искать, признак, время, проверка через VLM. Зона и порог — общие поля детектора. */
export function PipelineForm({ settings, schema, saved: stored, errors: refused, zones, zoned }: Props) {
  const t = useT();
  const { values, set, has, open } = settings;
  // Настройки детектора — одно свойство pipeline
  const locked = !open("pipeline");
  const field = schema.properties?.["pipeline"];
  const p = pipelineOf(values["pipeline"]);
  const saved = pipelineOf(stored);
  // Снятая проверка признака возвращается с прежними словами, пока окно открыто
  const kept = useRef<unknown>(undefined);
  if (!field || !has("pipeline")) return null;

  const errors: PipeErrors = { ...refused, ...missingOf(p, saved, t) };
  const write = (next: Pipeline | undefined) => set("pipeline", next);
  const put = (f: PipeField, value: unknown) => write(withField(p, saved, f, value));
  const at = (f: PipeField): FieldSchema => {
    const [name = "", inner] = f.split(".");
    const own = field.properties?.[name] ?? {};
    return inner ? (own.properties?.[inner] ?? {}) : own;
  };
  const number = (f: PipeField, help: MessageKey, unit: string) => (
    <div className="pipe-f" data-field={f}>
      <NumberRow
        label={t(`pipe.f.${f}`)}
        unit={unit}
        help={t(help)}
        min={at(f).minimum ?? 0}
        max={at(f).maximum ?? 100}
        step={at(f).type === "number" ? "any" : 1}
        disabled={locked}
        value={numberAt(p, f)}
        onChange={(n) => put(f, n)}
      />
      <Wrong text={errors[f]} />
    </div>
  );
  const sec = t("det.sec");
  const attribute = p?.["attribute"] !== undefined;
  const verify = valueAt(p, "verify.enabled") === true;
  const confidence = schema.properties?.["confidence"];
  return (
    <>
      <Section title={t("pipe.when")}>
        <Say p={p} zoned={zoned ?? isRecord(values["zone"])} entry={entryOf(p, values["confidence"])} />
      </Section>
      <Section title={t("pipe.f.prompts")}>
        <Prompts
          value={promptsOf(p)}
          max={at("prompts").maxItems ?? 8}
          length={at("prompts").items?.maxLength ?? 200}
          error={errors.prompts}
          disabled={locked}
          onChange={(next) => put("prompts", next)}
        />
        {has("confidence") && (
          <RangeRow
            label={t("det.confidence")}
            help={t("det.confidence.help")}
            unit=" %"
            min={confidence?.minimum ?? 10}
            max={confidence?.maximum ?? 99}
            disabled={!open("confidence")}
            value={typeof values["confidence"] === "number" ? values["confidence"] : 60}
            onChange={(v) => set("confidence", v, 60)}
          />
        )}
        <Backend field="detectBackend" schema={at("detectBackend")} p={p} error={errors} locked={locked} onPut={put} />
      </Section>
      {zones}
      <Section title={t("pipe.f.attribute")}>
        <SwitchRow
          label={t("pipe.attribute.on")}
          on={attribute}
          help={attribute ? undefined : t("pipe.attribute.off")}
          disabled={locked}
          onChange={(on) => {
            if (!on) kept.current = p?.["attribute"];
            write(without(p, "attribute", on ? (kept.current ?? saved?.["attribute"] ?? {}) : undefined));
          }}
        />
        {attribute && (
          <>
            <Line
              label={t("pipe.f.attribute.prompt")}
              value={textAt(p, "attribute.prompt")}
              hint={t("pipe.attribute.hint")}
              help={t("pipe.attribute.help")}
              length={at("attribute.prompt").maxLength ?? 200}
              error={errors["attribute.prompt"]}
              disabled={locked}
              onChange={(v) => put("attribute.prompt", v)}
            />
            <SegRow
              label={t("pipe.f.attribute.present")}
              value={valueAt(p, "attribute.present") === false ? "no" : "yes"}
              options={[
                ["yes", t("pipe.attribute.yes")],
                ["no", t("pipe.attribute.no")],
              ]}
              disabled={locked}
              onChange={(v) => put("attribute.present", v === "yes")}
            />
            <RangeRow
              label={t("pipe.f.attribute.threshold")}
              help={t("pipe.threshold.help")}
              unit=" %"
              min={at("attribute.threshold").minimum ?? 1}
              max={at("attribute.threshold").maximum ?? 100}
              disabled={locked}
              value={numberAt(p, "attribute.threshold")}
              onChange={(v) => put("attribute.threshold", v)}
            />
            <Wrong text={errors["attribute.threshold"]} />
            <Backend
              field="attribute.backend"
              schema={at("attribute.backend")}
              p={p}
              error={errors}
              locked={locked}
              onPut={put}
            />
          </>
        )}
      </Section>
      <Section title={t("pipe.time")}>
        {number("dwellSec", "pipe.dwell.help", sec)}
        {number("maxGapSec", "pipe.gap.help", sec)}
        {number("cooldownSec", "pipe.cooldown.help", sec)}
      </Section>
      <Section title={t("pipe.f.verify")}>
        <SwitchRow
          label={t("pipe.f.verify.enabled")}
          on={verify}
          help={verify ? undefined : t("pipe.verify.off")}
          disabled={locked}
          onChange={(on) => write(withVerify(p, saved, on))}
        />
        <Wrong text={errors["verify.enabled"]} />
        {verify && (
          <>
            <Question
              value={textAt(p, "verify.question")}
              length={at("verify.question").maxLength ?? 500}
              error={errors["verify.question"]}
              disabled={locked}
              onChange={(v) => put("verify.question", v)}
            />
            <SegRow
              label={t("pipe.f.verify.mode")}
              value={textAt(p, "verify.mode") === "always" ? "always" : "uncertain"}
              options={[
                ["uncertain", t("pipe.mode.uncertain")],
                ["always", t("pipe.mode.always")],
              ]}
              disabled={locked}
              onChange={(v) => put("verify.mode", v)}
            />
            {textAt(p, "verify.mode") !== "always" && (
              <>
                {number("verify.lowScore", "pipe.low.help", "%")}
                {number("verify.highScore", "pipe.high.help", "%")}
              </>
            )}
            <Pick
              label={t("pipe.f.verify.onError")}
              value={textAt(p, "verify.onError")}
              options={[
                ["mark", t("pipe.onError.mark")],
                ["drop", t("pipe.onError.drop")],
              ]}
              help={t("pipe.onError.help")}
              error={errors["verify.onError"]}
              disabled={locked}
              onChange={(v) => put("verify.onError", v)}
            />
          </>
        )}
      </Section>
    </>
  );
}

/** Настройки словами: когда детектор сработает. */
function Say({ p, zoned, entry }: { p: Pipeline | null; zoned: boolean; entry: number }) {
  const t = useT();
  const prompts = promptsOf(p);
  if (!prompts.length) return <div className="nt bk-warn">{t("pipe.idle")}</div>;
  const zone = zoned ? "yes" : "no";
  const sign = textAt(p, "attribute.prompt").trim();
  const dwell = numberAt(p, "dwellSec");
  const pause = numberAt(p, "cooldownSec");
  const high = numberAt(p, "verify.highScore");
  const always = textAt(p, "verify.mode") === "always";
  // Порог входа действует раньше границ: до VLM могут не дойти и спорные
  const idle = !always && entry >= high;
  return (
    <ol className="pipe-say">
      <li>{t("pipe.say.find", { list: quoted(prompts, t), zone })}</li>
      {sign && (
        <li>
          {t(valueAt(p, "attribute.present") === false ? "pipe.say.hasNot" : "pipe.say.has", {
            name: quoted([sign], t),
            // Признак один на все цели: «погрузчик без каски» — тоже сработка
            many: prompts.length > 1 ? "yes" : "no",
          })}
        </li>
      )}
      <li>{dwell ? t("pipe.say.dwell", { n: dwell, zone }) : t("pipe.say.atOnce")}</li>
      {valueAt(p, "verify.enabled") === true && (
        <li className={idle ? "pipe-warn" : undefined}>
          {always
            ? t("pipe.say.always")
            : idle
              ? t("pipe.say.unchecked", { entry, high })
              : t("pipe.say.uncertain", { low: Math.max(numberAt(p, "verify.lowScore"), entry), high })}
        </li>
      )}
      <li>{pause ? t("pipe.say.cooldown", { n: pause }) : t("pipe.say.repeat")}</li>
    </ol>
  );
}

function Wrong({ text }: { text: string | undefined }) {
  return (
    text !== undefined && (
      <small className="dfx-err" role="alert">
        {text}
      </small>
    )
  );
}

interface PromptsProps {
  value: readonly string[];
  max: number;
  length: number;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string[]) => void;
}
const clean = (list: readonly string[]) => list.map((s) => s.trim()).filter(Boolean);
/** Цели: строка на каждую. Пустая строка — только на экране, в настройки она не идёт. */
function Prompts({ value, max, length, error, disabled, onChange }: PromptsProps) {
  const t = useT();
  const [typed, setTyped] = useState<readonly string[] | null>(null);
  const fields = useRef<(HTMLInputElement | null)[]>([]);
  // Настройки сменились не здесь (сброс, отмена) — показываем их
  const rows = typed && same(clean(typed), value) ? typed : value.length ? value : [""];
  const put = (next: readonly string[]) => {
    setTyped(next);
    onChange(clean(next));
  };
  const full = rows.length >= max;
  const add = () => {
    if (!full && rows.every((s) => s.trim())) setTyped([...rows, ""]);
  };
  return (
    <div className="dw-f" role="group" aria-label={t("pipe.f.prompts")} data-field="prompts">
      {rows.map((text, i) => (
        <div className="pipe-row" key={i}>
          <input
            type="text"
            className={error !== undefined && !text.trim() ? "dw-txt dfx-bad" : "dw-txt"}
            aria-label={t("pipe.target", { n: i + 1 })}
            placeholder={t("pipe.target.hint")}
            maxLength={length}
            lang="en"
            aria-invalid={error !== undefined && !text.trim()}
            disabled={disabled}
            // Новая строка — сразу с курсором
            ref={(el) => {
              fields.current[i] = el;
              if (el && typed && i > 0 && i === rows.length - 1 && text === "" && !el.dataset["met"]) el.focus();
              if (el) el.dataset["met"] = "1";
            }}
            value={text}
            onChange={(e) => put(rows.map((s, j) => (j === i ? e.target.value : s)))}
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
          {rows.length > 1 && (
            <button
              type="button"
              className="btn-icon"
              aria-label={t("pipe.target.remove", { n: i + 1 })}
              title={t("pipe.target.remove", { n: i + 1 })}
              disabled={disabled}
              onClick={() => {
                put(rows.filter((_, j) => j !== i));
                // Кнопка исчезает вместе со строкой: курсор — в соседнюю цель
                requestAnimationFrame(() => fields.current[Math.max(0, i - 1)]?.focus());
              }}
            >
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      ))}
      <Wrong text={error} />
      {rows.some((s) => CYRILLIC.test(s)) && <p className="pipe-warn">{t("pipe.english")}</p>}
      <Help>{t("pipe.prompts.help")}</Help>
      <Button
        small
        className="pipe-add"
        disabled={disabled || full || rows.some((s) => !s.trim())}
        title={full ? t("pipe.target.max", { n: max }) : undefined}
        onClick={add}
      >
        <Icon name="plus" size={14} />
        {t("pipe.target.add")}
      </Button>
    </div>
  );
}

interface TextProps {
  value: string;
  length: number;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}
/** Строка на английском. */
function Line({
  label,
  value,
  hint,
  help,
  length,
  error,
  disabled,
  onChange,
}: TextProps & Record<"label" | "hint" | "help", string>) {
  const t = useT();
  const id = useId();
  return (
    <div className="dw-f" data-field="attribute.prompt">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        lang="en"
        className={error === undefined ? "dw-txt" : "dw-txt dfx-bad"}
        placeholder={hint}
        maxLength={length}
        aria-invalid={error !== undefined}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Wrong text={error} />
      {CYRILLIC.test(value) && <p className="pipe-warn">{t("pipe.english")}</p>}
      <Help>{help}</Help>
    </div>
  );
}

function Question({ value, length, error, disabled, onChange }: TextProps) {
  const t = useT();
  const id = useId();
  return (
    <div className="dw-f" data-field="verify.question">
      <label htmlFor={id}>{t("pipe.f.verify.question")}</label>
      <textarea
        id={id}
        rows={2}
        className={error === undefined ? "pipe-q" : "pipe-q dfx-bad"}
        placeholder={t("pipe.question.hint")}
        maxLength={length}
        aria-invalid={error !== undefined}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Wrong text={error} />
      <Help>{t("pipe.question.help")}</Help>
    </div>
  );
}

interface PickProps {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  help?: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}
function Pick({ label, value, options, help, error, disabled, onChange }: PickProps) {
  const id = useId();
  return (
    <div className="dw-f">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map(([code, text]) => (
          <option key={code} value={code}>
            {text}
          </option>
        ))}
      </select>
      <Wrong text={error} />
      {help && <Help>{help}</Help>}
    </div>
  );
}

interface BackendProps {
  field: "detectBackend" | "attribute.backend";
  schema: FieldSchema;
  p: Pipeline | null;
  error: PipeErrors;
  locked: boolean;
  onPut: (field: PipeField, value: string) => void;
}
/** Движок: поле есть, только когда система назвала значения. */
function Backend({ field, schema, p, error, locked, onPut }: BackendProps) {
  const t = useT();
  const text = useFieldText();
  const codes = (schema.enum ?? []).map(String);
  const names = codes.map((v) => [v, text.value(schema, v)] as const);
  useEffect(() => {
    for (const [code, name] of names) nameEngine(field, code, name);
  });
  const now = textAt(p, field);
  // Движок, которого в системе уже нет: видно, что стоит, и можно выбрать другой
  const gone = now !== "" && !codes.includes(now);
  if (!codes.length && !gone) return null;
  return (
    <Pick
      label={t(`pipe.f.${field}`)}
      value={now}
      options={[
        ["", t("pipe.backend.usual")],
        ...names,
        ...(gone ? [[now, t("pipe.backend.gone", { code: now })] as const] : []),
      ]}
      error={error[field]}
      disabled={locked}
      onChange={(v) => onPut(field, v)}
    />
  );
}
