import { useId, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Field } from "../../../form/Field";
import { typeOf, widgetOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import {
  buildAiModelOptions,
  formatAiModelLabel,
  useAiAccounts,
  useGitAccounts,
  useMailAccounts,
  type AiModelOption,
} from "../agt/api";
import type { AiAccount } from "../agt/types";
import { useDocumentsList } from "../documents/api";
import { without } from "../model";
import { IconButton } from "../parts";
import { LinesInput } from "./LinesInput";
import {
  formatPathList,
  isFileParam,
  isMultilineParam,
  parsePathList,
  schemaFileExamples,
  SkillFilesPicker,
  SkillTextLinesInput,
  splitSkillEntries,
  useKnownSkillPaths,
} from "./SkillFilesPicker";
import type { Task } from "./tasks";
import "../agt/agt.css";

type Params = Readonly<Record<string, unknown>>;
interface Props {
  /** Чьи поля: задания или сценария */
  task: Pick<Task, "fields" | "required">;
  params: Params;
  onChange: (params: Record<string, unknown>) => void;
  /** Поле, которое не приняла система */
  bad?: { name: string; why: string } | undefined;
  /** Компактные поля после скалярных параметров схемы и перед широкими полями (например, срок ожидания шага) */
  afterCompact?: ReactNode;
  /** Опциональный список учёток ИИ (для тестов без сетевого запроса) */
  aiAccounts?: readonly AiAccount[];
}

type LiveFieldSchema = FieldSchema & {
  "x-ui-source"?: string;
  "x-ui-enum-labels"?: Record<string, string>;
};

export function isMailAccountParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "mail_accounts") return true;
  if (src !== undefined) return false;
  return name === "mail_account" && typeOf(schema) === "string";
}

export function isDocumentParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "documents") return true;
  if (src !== undefined) return false;
  return (name === "document_id" || name === "document") && typeOf(schema) === "string";
}

export function isGitRepoParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "git_repos") return typeOf(schema) === "string";
  if (src !== undefined) return false;
  return name === "git_repo" && typeOf(schema) === "string";
}

export function isGitReposParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "git_repos") return typeOf(schema) === "array";
  if (src !== undefined) return false;
  return name === "git_repos" && typeOf(schema) === "array";
}

export function isAiModelParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "ai_models") return typeOf(schema) === "string";
  if (src !== undefined) return false;
  return name === "ai_model" && typeOf(schema) === "string";
}

export function isAiModelsParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "ai_models") return typeOf(schema) === "array";
  if (src !== undefined) return false;
  return name === "ai_models" && typeOf(schema) === "array";
}

/** Широкое поле параметра, которое должно занимать всю ширину сетки и идти после компактных скалярных полей. */
export function isWideParam(name: string, schema: FieldSchema): boolean {
  if (isAiModelParam(name, schema) || isAiModelsParam(name, schema)) return true;
  if (typeOf(schema) === "array" && !schema.items?.enum) return true;
  if (isFileParam(name, schema)) return true;
  const widget = widgetOf(schema);
  if (widget === "textarea" || widget === "multiselect" || widget === "upload") return true;
  return isMultilineParam(name, schema);
}

function formatDefault(
  schema: FieldSchema,
  t: ReturnType<typeof useT>,
  enumText: (schema: FieldSchema, v: string | number) => string,
): string | null {
  const usual = schema.default;
  if (usual === undefined || usual === null) return null;
  if (typeof usual === "boolean") return usual ? t("agt.common.yes") : t("agt.common.no");
  if (typeof usual === "number") return String(usual);
  if (typeof usual === "string") {
    if (usual === "") return null;
    if (schema.enum?.includes(usual)) return enumText(schema, usual);
    return usual;
  }
  if (Array.isArray(usual)) {
    const items = usual
      .map((x) => {
        const s = String(x).trim();
        if (!s) return "";
        return schema.items?.enum?.includes(s) ? enumText(schema.items, s) : s;
      })
      .filter(Boolean);
    return items.length ? items.join(", ") : null;
  }
  return null;
}

function fallbackEnumLabelsOf(schema: FieldSchema): FieldSchema["x-enum-labels"] {
  if (schema["x-enum-labels"]) return schema["x-enum-labels"];
  const ui = (schema as LiveFieldSchema)["x-ui-enum-labels"];
  if (!ui) return undefined;
  return Object.fromEntries(Object.entries(ui).map(([k, text]) => [k, { text }]));
}

/** Поля запуска по схеме. Пустое поле в запуск не идёт. */
export function ParamFields({ task, params, onChange, bad, afterCompact, aiAccounts: aiAccountsProp }: Props) {
  const t = useT();
  const fieldText = useFieldText();
  const { accounts: mailAccounts, isPending: mailAccountsPending } = useMailAccounts();
  const { repoOptions: gitRepoOptions, isPending: gitAccountsPending } = useGitAccounts();
  const { accounts: fetchedAiAccounts, isPending: aiAccountsPending } = useAiAccounts(aiAccountsProp === undefined);
  const aiAccounts = aiAccountsProp ?? fetchedAiAccounts;
  const aiModelOptions = buildAiModelOptions(aiAccounts);
  const { items: documents } = useDocumentsList();
  const put = (name: string, v: unknown) =>
    onChange(v === undefined || v === null || v === "" ? without(params, name) : { ...params, [name]: v });

  const enrichLiveSchema = (
    name: string,
    raw: FieldSchema,
  ): { schema: FieldSchema; noMailHint: boolean; noGitHint: boolean; noAiHint: boolean } => {
    if (isGitReposParam(name, raw)) {
      const enumLabels: Record<string, { text: string }> = {};
      const ids: string[] = [];
      const seen = new Set<string>();
      for (const opt of gitRepoOptions) {
        ids.push(opt.id);
        seen.add(opt.id);
        enumLabels[opt.id] = { text: opt.label };
      }
      const currentVals = Array.isArray(params[name]) ? params[name].map(String).filter(Boolean) : [];
      const defaultVals = Array.isArray(raw.default) ? raw.default.map(String).filter(Boolean) : [];
      for (const extra of [...currentVals, ...defaultVals]) {
        if (!seen.has(extra)) {
          ids.push(extra);
          seen.add(extra);
          enumLabels[extra] = { text: extra };
        }
      }
      const next: LiveFieldSchema = {
        ...raw,
        items: {
          ...(raw.items ?? {}),
          type: "string",
          enum: ids,
          "x-enum-labels": enumLabels,
        },
      };
      return {
        schema: next,
        noMailHint: false,
        noGitHint: gitRepoOptions.length === 0 && !gitAccountsPending,
        noAiHint: false,
      };
    }

    if (typeOf(raw) === "array") return { schema: raw, noMailHint: false, noGitHint: false, noAiHint: false };

    if (isAiModelParam(name, raw)) {
      const uiLabels: Record<string, string> = {};
      const enumLabels: Record<string, { text: string }> = {};
      const ids: string[] = [];
      const seen = new Set<string>();
      for (const opt of aiModelOptions) {
        ids.push(opt.value);
        seen.add(opt.value);
        uiLabels[opt.value] = opt.label;
        enumLabels[opt.value] = { text: opt.label };
      }
      const currentVal = typeof params[name] === "string" ? params[name].trim() : "";
      const defaultVal = typeof raw.default === "string" ? raw.default.trim() : "";
      for (const extra of [currentVal, defaultVal]) {
        if (extra && !seen.has(extra)) {
          ids.push(extra);
          seen.add(extra);
          const lbl = formatAiModelLabel(extra, aiAccounts);
          uiLabels[extra] = lbl;
          enumLabels[extra] = { text: lbl };
        }
      }
      const fallbackEnumLabels = ids.length === 0 ? fallbackEnumLabelsOf(raw) : undefined;
      const next: LiveFieldSchema = {
        ...raw,
        ...(!raw["x-label"] && !raw.title ? { "x-label": { text: t("agt.work.aiModel") } } : {}),
        enum: ids.length > 0 ? ids : (raw.enum ?? []),
        "x-ui-widget": "select",
        ...(ids.length > 0
          ? { "x-ui-enum-labels": uiLabels, "x-enum-labels": enumLabels }
          : fallbackEnumLabels
            ? { "x-enum-labels": fallbackEnumLabels }
            : {}),
      };
      return {
        schema: next,
        noMailHint: false,
        noGitHint: false,
        noAiHint: aiModelOptions.length === 0 && !aiAccountsPending,
      };
    }

    if (isMailAccountParam(name, raw)) {
      if (mailAccounts.length > 0) {
        const uiLabels: Record<string, string> = {};
        const enumLabels: Record<string, { text: string }> = {};
        const ids: string[] = [];
        for (const acc of mailAccounts) {
          const text = acc.login ? `${acc.name} (${acc.login})` : acc.name;
          ids.push(acc.id);
          uiLabels[acc.id] = text;
          enumLabels[acc.id] = { text };
        }
        const next: LiveFieldSchema = {
          ...raw,
          enum: ids,
          "x-ui-widget": "select",
          "x-ui-enum-labels": uiLabels,
          "x-enum-labels": enumLabels,
        };
        return { schema: next, noMailHint: false, noGitHint: false, noAiHint: false };
      }
      const fallbackEnumLabels = fallbackEnumLabelsOf(raw);
      const next: LiveFieldSchema = {
        ...raw,
        enum: raw.enum ?? [],
        "x-ui-widget": "select",
        ...(fallbackEnumLabels ? { "x-enum-labels": fallbackEnumLabels } : {}),
      };
      return { schema: next, noMailHint: !mailAccountsPending, noGitHint: false, noAiHint: false };
    }

    if (isDocumentParam(name, raw)) {
      if (documents.length > 0) {
        const uiLabels: Record<string, string> = {};
        const enumLabels: Record<string, { text: string }> = {};
        const ids: string[] = [];
        for (const d of documents) {
          const text = d.name ? `${d.name} (${d.id})` : d.id;
          ids.push(d.id);
          uiLabels[d.id] = text;
          enumLabels[d.id] = { text };
        }
        const next: LiveFieldSchema = {
          ...raw,
          enum: ids,
          "x-ui-widget": "select",
          "x-ui-enum-labels": uiLabels,
          "x-enum-labels": enumLabels,
        };
        return { schema: next, noMailHint: false, noGitHint: false, noAiHint: false };
      }
      const fallbackEnumLabels = fallbackEnumLabelsOf(raw);
      const next: LiveFieldSchema = {
        ...raw,
        enum: raw.enum ?? [],
        "x-ui-widget": "select",
        ...(fallbackEnumLabels ? { "x-enum-labels": fallbackEnumLabels } : {}),
      };
      return { schema: next, noMailHint: false, noGitHint: false, noAiHint: false };
    }

    if (isGitRepoParam(name, raw)) {
      if (gitRepoOptions.length > 0) {
        const uiLabels: Record<string, string> = {};
        const enumLabels: Record<string, { text: string }> = {};
        const ids: string[] = [];
        for (const opt of gitRepoOptions) {
          ids.push(opt.id);
          uiLabels[opt.id] = opt.label;
          enumLabels[opt.id] = { text: opt.label };
        }
        const next: LiveFieldSchema = {
          ...raw,
          enum: ids,
          "x-ui-widget": "select",
          "x-ui-enum-labels": uiLabels,
          "x-enum-labels": enumLabels,
        };
        return { schema: next, noMailHint: false, noGitHint: false, noAiHint: false };
      }
      const fallbackEnumLabels = fallbackEnumLabelsOf(raw);
      const next: LiveFieldSchema = {
        ...raw,
        enum: raw.enum ?? [],
        "x-ui-widget": "select",
        ...(fallbackEnumLabels ? { "x-enum-labels": fallbackEnumLabels } : {}),
      };
      return { schema: next, noMailHint: false, noGitHint: !gitAccountsPending, noAiHint: false };
    }

    return { schema: raw, noMailHint: false, noGitHint: false, noAiHint: false };
  };

  const compactFields = task.fields.filter(([name, schema]) => !isWideParam(name, schema));
  const wideFields = task.fields.filter(([name, schema]) => isWideParam(name, schema));

  const renderField = ([name, rawSchema]: Task["fields"][number]) => {
    const required = task.required.includes(name);
    const error = bad?.name === name ? bad.why : undefined;

    if (isAiModelParam(name, rawSchema)) {
      const defaultRaw = typeof rawSchema.default === "string" ? rawSchema.default.trim() : "";
      const defaultHint = defaultRaw
        ? t("agt.work.defaultHint", { value: formatAiModelLabel(defaultRaw, aiAccounts) })
        : t("agt.work.aiModelDefault");
      return (
        <AiModelChips
          key={name}
          name={name}
          schema={rawSchema}
          value={params[name]}
          required={required}
          error={error}
          defaultHint={defaultHint}
          accounts={aiAccounts}
          modelOptions={aiModelOptions}
          noAiHint={aiModelOptions.length === 0 && !aiAccountsPending}
          onChange={(v) => put(name, v)}
        />
      );
    }

    if (isAiModelsParam(name, rawSchema)) {
      const defaultList = Array.isArray(rawSchema.default)
        ? rawSchema.default.map((x) => formatAiModelLabel(String(x).trim(), aiAccounts)).filter(Boolean)
        : [];
      const defaultHint = defaultList.length ? t("agt.work.defaultHint", { value: defaultList.join(", ") }) : undefined;
      return (
        <AiModelsList
          key={name}
          name={name}
          schema={rawSchema}
          value={params[name]}
          required={required}
          error={error}
          defaultHint={defaultHint}
          accounts={aiAccounts}
          modelOptions={aiModelOptions}
          noAiHint={aiModelOptions.length === 0 && !aiAccountsPending}
          onChange={(v) => put(name, v)}
        />
      );
    }

    const { schema, noMailHint, noGitHint, noAiHint } = enrichLiveSchema(name, rawSchema);
    const defaultVal = formatDefault(schema, t, fieldText.value);
    const defaultHint = defaultVal !== null ? t("agt.work.defaultHint", { value: defaultVal }) : undefined;
    const files = isFileParam(name, schema);
    const isLines = typeOf(schema) === "array" && !schema.items?.enum;

    if (isLines) {
      return (
        <Lines
          key={name}
          name={name}
          schema={schema}
          value={params[name]}
          required={required}
          error={error}
          files={files}
          defaultHint={defaultHint}
          onChange={(v) => put(name, v)}
        />
      );
    }

    if (files && typeOf(schema) === "string" && !schema.enum) {
      return (
        <StringFiles
          key={name}
          name={name}
          schema={schema}
          value={params[name]}
          required={required}
          error={error}
          defaultHint={defaultHint}
          onChange={(v) => put(name, v)}
        />
      );
    }

    const widget = widgetOf(schema);
    const multiline = isMultilineParam(name, schema) && typeOf(schema) === "string" && !schema.enum;
    const wide = isWideParam(name, schema);
    let effectiveSchema =
      defaultHint && widget === "text" && !schema.examples ? { ...schema, examples: [defaultHint] } : schema;
    if (multiline && widget !== "textarea") {
      effectiveSchema = { ...effectiveSchema, "x-ui-widget": "textarea" };
    }
    const emptyLabel =
      widget === "select"
        ? (defaultHint ?? (isAiModelParam(name, rawSchema) ? t("agt.work.aiModelDefault") : undefined))
        : undefined;

    const field = (
      <Field
        key={name}
        name={name}
        schema={effectiveSchema}
        value={params[name]}
        required={required}
        error={error}
        emptyLabel={emptyLabel}
        inherited={widget === "switch" ? defaultHint : undefined}
        hint={(() => {
          const hints: string[] = [];
          if (defaultHint && widget !== "switch") hints.push(defaultHint);
          if (noMailHint) hints.push(t("agt.work.noMailAccountsHint"));
          if (noGitHint) hints.push(t("agt.work.noGitAccountsHint"));
          if (noAiHint) hints.push(t("agt.work.noAiAccountsHint"));
          if (hints.length === 0) return undefined;
          return (
            <>
              {hints.map((h) => (
                <small key={h} className="sub agt-default-hint">
                  {h}
                </small>
              ))}
            </>
          );
        })()}
        onChange={(v) => put(name, v)}
      />
    );

    if (wide) {
      return (
        <div key={name} className="agt-param-wide">
          {field}
        </div>
      );
    }

    return field;
  };

  return (
    <>
      {compactFields.map(renderField)}
      {afterCompact}
      {wideFields.map(renderField)}
    </>
  );
}

interface AiModelChipsProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  error: string | undefined;
  defaultHint: string | undefined;
  accounts: readonly AiAccount[];
  modelOptions: readonly AiModelOption[];
  noAiHint: boolean;
  onChange: (value: string | undefined) => void;
}

/** Одиночный выбор модели ИИ чипами .sf-multi (как у Git-репозиториев, но выбрать можно только одну). */
function AiModelChips({
  name,
  schema,
  value,
  required,
  error,
  defaultHint,
  accounts,
  modelOptions,
  noAiHint,
  onChange,
}: AiModelChipsProps) {
  const id = useId();
  const t = useT();
  const { label } = useFieldText();
  const fieldLabel = schema["x-label"] || schema.title ? label(name, schema) : t("agt.work.aiModel");
  const selected = typeof value === "string" ? value.trim() : "";
  const hasSelected = selected !== "" && modelOptions.some((o) => o.value === selected);
  const options =
    selected !== "" && !hasSelected
      ? [...modelOptions, { value: selected, label: formatAiModelLabel(selected, accounts) }]
      : modelOptions;

  return (
    <div className="agt-param-wide">
      <label htmlFor={id}>
        {fieldLabel}
        {required && " *"}
      </label>
      {options.length > 0 && (
        <div className={error ? "sf-multi bad sf-bad" : "sf-multi"} id={id} role="radiogroup">
          {options.map((opt) => (
            <label key={opt.value} className="chk">
              <input
                type="checkbox"
                checked={selected === opt.value}
                onChange={() => onChange(selected === opt.value ? undefined : opt.value)}
              />{" "}
              {opt.label}
            </label>
          ))}
        </div>
      )}
      {defaultHint && <small className="sub agt-default-hint">{defaultHint}</small>}
      {noAiHint && <small className="sub agt-default-hint">{t("agt.work.noAiAccountsHint")}</small>}
      {error && (
        <small className="sub">
          <span className="bk-bad">{error}</span>
        </small>
      )}
    </div>
  );
}

interface AiModelsListProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  error: string | undefined;
  defaultHint: string | undefined;
  accounts: readonly AiAccount[];
  modelOptions: readonly AiModelOption[];
  noAiHint: boolean;
  onChange: (value: string[] | undefined) => void;
}

/** Список моделей ИИ (array с x-ui-source: "ai_models"): строки <select> и кнопка «+ Добавить». */
function AiModelsList({
  name,
  schema,
  value,
  required,
  error,
  defaultHint,
  accounts,
  modelOptions,
  noAiHint,
  onChange,
}: AiModelsListProps) {
  const id = useId();
  const t = useT();
  const { label } = useFieldText();
  const fieldLabel = label(name, schema);
  const list = Array.isArray(value) ? value.map(String) : [];

  const updateAt = (index: number, nextVal: string) => {
    const next = list.with(index, nextVal);
    onChange(next.length ? next : undefined);
  };
  const removeAt = (index: number) => {
    const next = list.toSpliced(index, 1);
    onChange(next.length ? next : undefined);
  };
  const addRow = () => {
    const nextVal = modelOptions.find((o) => !list.includes(o.value))?.value ?? modelOptions[0]?.value ?? "";
    onChange([...list, nextVal]);
  };

  return (
    <div className="agt-param-wide">
      <label htmlFor={list.length > 0 ? `${id}-0` : id}>
        {fieldLabel}
        {required && " *"}
      </label>
      <div className="agt-ai-models-list" id={id}>
        {list.map((val, idx) => {
          const known = val === "" || modelOptions.some((o) => o.value === val);
          return (
            <div key={idx} className="agt-ai-models-row">
              <select
                id={`${id}-${idx}`}
                aria-label={`${fieldLabel} #${idx + 1}`}
                className={error ? "bad sf-bad" : undefined}
                aria-invalid={!!error || undefined}
                value={val}
                onChange={(e) => updateAt(idx, e.target.value)}
              >
                <option value="">{t("agt.common.none")}</option>
                {!known && <option value={val}>{formatAiModelLabel(val, accounts)}</option>}
                {modelOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <IconButton icon="x" label={t("rules.remove")} onClick={() => removeAt(idx)} />
            </div>
          );
        })}
        <div>
          <Button small onClick={addRow}>
            <Icon name="plus" /> {t("agt.ai.addModelBtn")}
          </Button>
        </div>
      </div>
      {defaultHint && <small className="sub agt-default-hint">{defaultHint}</small>}
      {noAiHint && <small className="sub agt-default-hint">{t("agt.work.noAiAccountsHint")}</small>}
      {error && (
        <small className="sub">
          <span className="bk-bad">{error}</span>
        </small>
      )}
    </div>
  );
}

interface LinesProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  error: string | undefined;
  files: boolean;
  defaultHint: string | undefined;
  onChange: (value: string[] | undefined) => void;
}
/** Несколько строк (или список файлов навыков). */
function Lines({ name, schema, value, required, error, files, defaultHint, onChange }: LinesProps) {
  const id = useId();
  const t = useT();
  const { label } = useFieldText();
  const list = Array.isArray(value) ? value.map(String) : [];
  const examples = files ? schemaFileExamples(schema) : [];
  const knownPaths = useKnownSkillPaths(examples);
  const { files: selectedFiles, texts } = files ? splitSkillEntries(list, knownPaths) : { files: [], texts: list };
  const caption = (
    <label htmlFor={id}>
      {label(name, schema)}
      {required && " *"}
    </label>
  );
  return (
    <div className="agt-param-wide">
      {files ? (
        <>
          <SkillFilesPicker
            header={caption}
            selected={list}
            schemaExamples={examples}
            onChange={(next) => onChange(next.length ? next : undefined)}
          />
          <SkillTextLinesInput
            id={id}
            value={texts}
            bad={!!error}
            placeholder={t("agt.work.skillsTextPlaceholder")}
            onChange={(nextTexts) => {
              const merged = [...selectedFiles, ...nextTexts];
              onChange(merged.length ? merged : undefined);
            }}
          />
        </>
      ) : (
        <>
          {caption}
          <LinesInput
            id={id}
            value={list}
            bad={!!error}
            unique={false}
            onChange={(next) => onChange(next.length ? next : undefined)}
          />
        </>
      )}
      {defaultHint && <small className="sub agt-default-hint">{defaultHint}</small>}
      {error && (
        <small className="sub">
          <span className="bk-bad">{error}</span>
        </small>
      )}
    </div>
  );
}

interface StringFilesProps {
  name: string;
  schema: FieldSchema;
  value: unknown;
  required: boolean;
  error: string | undefined;
  defaultHint: string | undefined;
  onChange: (value: string | undefined) => void;
}
/** Строковое поле путей к файлам навыков с выбором файлов и подсказкой по умолчанию. */
function StringFiles({ name, schema, value, required, error, defaultHint, onChange }: StringFilesProps) {
  const id = useId();
  const t = useT();
  const { label } = useFieldText();
  const text = typeof value === "string" ? value : "";
  const selected = parsePathList(text);
  const examples = schemaFileExamples(schema);
  const knownPaths = useKnownSkillPaths(examples);
  const { files: selectedFiles, texts } = splitSkillEntries(selected, knownPaths);
  const caption = (
    <label htmlFor={id}>
      {label(name, schema)}
      {required && " *"}
    </label>
  );
  return (
    <div className="agt-param-wide">
      <SkillFilesPicker
        header={caption}
        selected={selected}
        schemaExamples={examples}
        onChange={(next) => onChange(next.length ? formatPathList(next) : undefined)}
      />
      <SkillTextLinesInput
        id={id}
        value={texts}
        bad={!!error}
        placeholder={t("agt.work.skillsTextPlaceholder")}
        onChange={(nextTexts) => {
          const merged = [...selectedFiles, ...nextTexts];
          onChange(merged.length ? formatPathList(merged) : undefined);
        }}
      />
      {defaultHint && <small className="sub agt-default-hint">{defaultHint}</small>}
      {error && (
        <small className="sub">
          <span className="bk-bad">{error}</span>
        </small>
      )}
    </div>
  );
}
