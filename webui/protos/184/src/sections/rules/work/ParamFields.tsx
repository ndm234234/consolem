import { useId, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Field } from "../../../form/Field";
import { typeOf, widgetOf, type FieldSchema } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { useGitAccounts, useMailAccounts } from "../agt/api";
import { useDocumentsList } from "../documents/api";
import { without } from "../model";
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
}

/** Широкое поле параметра, которое должно занимать всю ширину сетки и идти после компактных скалярных полей. */
export function isWideParam(name: string, schema: FieldSchema): boolean {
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

type LiveFieldSchema = FieldSchema & {
  "x-ui-source"?: string;
  "x-ui-enum-labels"?: Record<string, string>;
};

function isMailAccountParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "mail_accounts") return true;
  if (src !== undefined) return false;
  return name === "mail_account" && typeOf(schema) === "string";
}

function isDocumentParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "documents") return true;
  if (src !== undefined) return false;
  return (name === "document_id" || name === "document") && typeOf(schema) === "string";
}

function isGitRepoParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "git_repos") return typeOf(schema) === "string";
  if (src !== undefined) return false;
  return name === "git_repo" && typeOf(schema) === "string";
}

function isGitReposParam(name: string, schema: FieldSchema): boolean {
  const src = (schema as LiveFieldSchema)["x-ui-source"];
  if (src === "git_repos") return typeOf(schema) === "array";
  if (src !== undefined) return false;
  return name === "git_repos" && typeOf(schema) === "array";
}

function fallbackEnumLabelsOf(schema: FieldSchema): FieldSchema["x-enum-labels"] {
  if (schema["x-enum-labels"]) return schema["x-enum-labels"];
  const ui = (schema as LiveFieldSchema)["x-ui-enum-labels"];
  if (!ui) return undefined;
  return Object.fromEntries(Object.entries(ui).map(([k, text]) => [k, { text }]));
}

/** Поля запуска по схеме. Пустое поле в запуск не идёт. */
export function ParamFields({ task, params, onChange, bad, afterCompact }: Props) {
  const t = useT();
  const fieldText = useFieldText();
  const { accounts: mailAccounts, isPending: mailAccountsPending } = useMailAccounts();
  const { repoOptions: gitRepoOptions, isPending: gitAccountsPending } = useGitAccounts();
  const { items: documents } = useDocumentsList();
  const put = (name: string, v: unknown) =>
    onChange(v === undefined || v === null || v === "" ? without(params, name) : { ...params, [name]: v });

  const enrichLiveSchema = (
    name: string,
    raw: FieldSchema,
  ): { schema: FieldSchema; noMailHint: boolean; noGitHint: boolean } => {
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
      return { schema: next, noMailHint: false, noGitHint: gitRepoOptions.length === 0 && !gitAccountsPending };
    }

    if (typeOf(raw) === "array") return { schema: raw, noMailHint: false, noGitHint: false };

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
        return { schema: next, noMailHint: false, noGitHint: false };
      }
      const fallbackEnumLabels = fallbackEnumLabelsOf(raw);
      const next: LiveFieldSchema = {
        ...raw,
        enum: raw.enum ?? [],
        "x-ui-widget": "select",
        ...(fallbackEnumLabels ? { "x-enum-labels": fallbackEnumLabels } : {}),
      };
      return { schema: next, noMailHint: !mailAccountsPending, noGitHint: false };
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
        return { schema: next, noMailHint: false, noGitHint: false };
      }
      const fallbackEnumLabels = fallbackEnumLabelsOf(raw);
      const next: LiveFieldSchema = {
        ...raw,
        enum: raw.enum ?? [],
        "x-ui-widget": "select",
        ...(fallbackEnumLabels ? { "x-enum-labels": fallbackEnumLabels } : {}),
      };
      return { schema: next, noMailHint: false, noGitHint: false };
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
        return { schema: next, noMailHint: false, noGitHint: false };
      }
      const fallbackEnumLabels = fallbackEnumLabelsOf(raw);
      const next: LiveFieldSchema = {
        ...raw,
        enum: raw.enum ?? [],
        "x-ui-widget": "select",
        ...(fallbackEnumLabels ? { "x-enum-labels": fallbackEnumLabels } : {}),
      };
      return { schema: next, noMailHint: false, noGitHint: !gitAccountsPending };
    }

    return { schema: raw, noMailHint: false, noGitHint: false };
  };

  const compactFields = task.fields.filter(([name, schema]) => !isWideParam(name, schema));
  const wideFields = task.fields.filter(([name, schema]) => isWideParam(name, schema));

  const renderField = ([name, rawSchema]: Task["fields"][number]) => {
    const { schema, noMailHint, noGitHint } = enrichLiveSchema(name, rawSchema);
    const required = task.required.includes(name);
    const error = bad?.name === name ? bad.why : undefined;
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

    const field = (
      <Field
        key={name}
        name={name}
        schema={effectiveSchema}
        value={params[name]}
        required={required}
        error={error}
        emptyLabel={widget === "select" ? defaultHint : undefined}
        inherited={widget === "switch" ? defaultHint : undefined}
        hint={(() => {
          const hints: string[] = [];
          if (defaultHint && widget !== "switch") hints.push(defaultHint);
          if (noMailHint) hints.push(t("agt.work.noMailAccountsHint"));
          if (noGitHint) hints.push(t("agt.work.noGitAccountsHint"));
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
