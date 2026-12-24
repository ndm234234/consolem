import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown, valueAt } from "../../../core/draft/draft";
import { covers, editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useFieldError } from "../../../form/errorText";
import { typeOf, type FieldSchema } from "../../../form/schema";
import {
  CODE,
  LAUNCH_TYPES,
  launchFields,
  launchSchema,
  retyped,
  withOptions,
  withTitle,
  type LaunchField,
  type LaunchType,
} from "../../../form/work/launch";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { buildAiModelOptions, formatAiModelLabel, useAiAccounts, useGitAccounts, useMailAccounts } from "../agt/api";
import { useDocumentsList } from "../documents/api";
import { IconButton } from "../parts";
import { LinesInput } from "./LinesInput";
import { useObjectLocked } from "./ObjectFields";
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

const PATH = ["properties", "paramsSchema"];

// Таблица транслитерации строчных букв кириллицы U+0430..U+044F (а..я); ё (U+0451) обрабатывается отдельно
const CYR_LATIN = [
  "a",
  "b",
  "v",
  "g",
  "d",
  "e",
  "zh",
  "z",
  "i",
  "y",
  "k",
  "l",
  "m",
  "n",
  "o",
  "p",
  "r",
  "s",
  "t",
  "u",
  "f",
  "kh",
  "ts",
  "ch",
  "sh",
  "shch",
  "",
  "y",
  "",
  "e",
  "yu",
  "ya",
] as const;

function translitCode(title: string): string {
  const lower = title.toLowerCase();
  let raw = "";
  for (let i = 0; i < lower.length; i += 1) {
    const code = lower.charCodeAt(i);
    if (code === 0x0451) {
      raw += "yo";
    } else if (code >= 0x0430 && code <= 0x044f) {
      raw += CYR_LATIN[code - 0x0430] ?? "";
    } else {
      raw += lower[i] ?? "";
    }
  }
  const slug = raw
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  if (!slug) return "";
  return /^[0-9]/.test(slug) ? `f_${slug}` : slug;
}

function uniqueCode(title: string, fallback: string, taken: (code: string) => boolean): string {
  const base = translitCode(title);
  if (!base || !CODE.test(base)) return fallback;
  if (!taken(base)) return base;
  let suffix = 2;
  while (taken(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

type LiveFieldSchema = FieldSchema & {
  "x-ui-source"?: string;
  "x-ui-enum-labels"?: Record<string, string>;
};

function isMailAccountField(f: Pick<LaunchField, "code" | "type" | "schema">): boolean {
  const src = (f.schema as LiveFieldSchema)["x-ui-source"];
  if (src === "mail_accounts") return true;
  if (src !== undefined) return false;
  return f.code === "mail_account" && (f.type === "string" || f.type === "choice");
}

function isDocumentField(f: Pick<LaunchField, "code" | "type" | "schema">): boolean {
  const src = (f.schema as LiveFieldSchema)["x-ui-source"];
  if (src === "documents") return true;
  if (src !== undefined) return false;
  return (f.code === "document_id" || f.code === "document") && (f.type === "string" || f.type === "choice");
}

function isGitRepoField(f: Pick<LaunchField, "code" | "type" | "schema">): boolean {
  const src = (f.schema as LiveFieldSchema)["x-ui-source"];
  if (src === "git_repos") return typeOf(f.schema) !== "array";
  if (src !== undefined) return false;
  return f.code === "git_repo" && (f.type === "string" || f.type === "choice");
}

function isGitReposField(f: Pick<LaunchField, "code" | "type" | "schema">): boolean {
  const src = (f.schema as LiveFieldSchema)["x-ui-source"];
  if (src === "git_repos") return typeOf(f.schema) === "array";
  if (src !== undefined) return false;
  return f.code === "git_repos" && typeOf(f.schema) === "array";
}

function isAiModelField(f: Pick<LaunchField, "code" | "type" | "schema">): boolean {
  const src = (f.schema as LiveFieldSchema)["x-ui-source"];
  if (src === "ai_models") return typeOf(f.schema) !== "array";
  if (src !== undefined) return false;
  return f.code === "ai_model" && (f.type === "string" || f.type === "choice");
}

function fallbackOptionLabel(schema: FieldSchema, id: string): string {
  const fromEnum = schema["x-enum-labels"]?.[id]?.text;
  if (fromEnum) return fromEnum;
  const fromUi = (schema as LiveFieldSchema)["x-ui-enum-labels"]?.[id];
  if (fromUi) return fromUi;
  return id;
}

function withDefault(schema: FieldSchema, value: unknown): FieldSchema {
  const rest = { ...schema };
  delete rest.default;
  return value === undefined ? rest : { ...rest, default: value };
}

function withLiveDefault(
  schema: FieldSchema,
  value: string | undefined,
  liveItems: readonly { id: string; label: string }[],
): FieldSchema {
  const next = withDefault(schema, value) as LiveFieldSchema;
  if (!schema.enum) return next;
  const ids = liveItems.map((x) => x.id);
  if (value && !ids.includes(value)) ids.push(value);
  if (ids.length === 0) return next;
  const uiLabels: Record<string, string> = {};
  const enumLabels: Record<string, { text: string }> = {};
  for (const item of liveItems) {
    uiLabels[item.id] = item.label;
    enumLabels[item.id] = { text: item.label };
  }
  if (value && !uiLabels[value]) {
    const lbl = fallbackOptionLabel(schema, value);
    uiLabels[value] = lbl;
    enumLabels[value] = { text: lbl };
  }
  const updated: LiveFieldSchema = {
    ...next,
    enum: ids,
    "x-ui-enum-labels": uiLabels,
    "x-enum-labels": enumLabels,
  };
  return updated;
}

type ParamTypeValue = LaunchType | "files" | "mail_account" | "document" | "git_repo" | "git_repos" | "ai_model";

function retypedParam(schema: FieldSchema, target: ParamTypeValue): FieldSchema {
  if (target === "mail_account" || target === "document" || target === "git_repo" || target === "ai_model") {
    const { title, description } = schema;
    const src =
      target === "mail_account"
        ? "mail_accounts"
        : target === "document"
          ? "documents"
          : target === "git_repo"
            ? "git_repos"
            : "ai_models";
    const next: LiveFieldSchema = {
      type: "string",
      "x-ui-source": src,
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
    };
    return next;
  }
  if (target === "git_repos") {
    const { title, description } = schema;
    const next: LiveFieldSchema = {
      type: "array",
      items: { type: "string" },
      "x-ui-source": "git_repos",
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
    };
    return next;
  }
  if (target === "files") {
    const next: FieldSchema & Record<string, unknown> = {
      ...retyped(schema, "lines"),
      "x-ui-files": true,
    };
    delete next["x-ui-source"];
    const prevDefault = schema.default;
    if (typeof prevDefault === "string") {
      const list = parsePathList(prevDefault);
      if (list.length > 0) next.default = list;
    } else if (Array.isArray(prevDefault) && prevDefault.every((x) => typeof x === "string")) {
      const list = prevDefault.map((x) => x.trim()).filter(Boolean);
      if (list.length > 0) next.default = list;
    }
    return next;
  }
  const next: FieldSchema & Record<string, unknown> = { ...retyped(schema, target) };
  delete next["x-ui-files"];
  delete next["x-ui-source"];
  const prev = schema as Record<string, unknown>;
  if (target === "string") {
    if (prev["x-ui-multiline"] === true) next["x-ui-multiline"] = true;
    if (typeof prev["x-ui-widget"] === "string" && prev["x-ui-widget"] !== "select") {
      next["x-ui-widget"] = prev["x-ui-widget"];
    }
  }
  return next;
}

/** «Что задают при запуске» сценария: правка — в черновике объекта. */
export function LaunchFields({ unit }: { unit: Unit }) {
  const t = useT();
  const errorText = useFieldError();
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], PATH));
  const error = useDrafts((s) => s.errors[unit.uid])?.find((e) => covers(e, PATH));
  const saved = valueAt(unit, PATH);
  return (
    <LaunchEditor
      value={value}
      saved={saved}
      locked={useObjectLocked(unit, "paramsSchema")}
      error={error && errorText(error)}
      empty={t("work.launch.empty")}
      hint={t("agt.work.launchHintWaiting")}
      onChange={(next) => editUnit(unit, PATH, next)}
    />
  );
}

interface EditorProps {
  /** paramsSchema */
  value: unknown;
  /** То же на сервере; у нового объекта — нет */
  saved?: unknown;
  locked?: boolean;
  error?: string | undefined;
  empty: string;
  hint: string;
  /** undefined — полей нет и не было */
  onChange: (value: unknown) => void;
}
/** Поля, которые заполняет тот, кто запускает: закладки параметров и панель выбранного. */
export function LaunchEditor({ value, saved, locked = false, error, empty, hint, onChange }: EditorProps) {
  const t = useT();
  const uid = useId();
  // Параметр остаётся собой, когда меняется его внутренний код: новый код → исходный ключ
  const [ids, setIds] = useState<Readonly<Record<string, string>>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeInputRef = useRef<HTMLInputElement>(null);
  const pendingFocusRef = useRef<string | null>(null);

  const fields = launchFields(value);
  const kept = new Set(launchFields(saved).map((f) => f.code));
  const idOf = (code: string) => ids[code] ?? code;
  const set = (next: readonly LaunchField[]) =>
    onChange(!next.length && saved === undefined ? undefined : launchSchema(value, next));

  const preferredIndex = fields.findIndex(
    (f) => isMailAccountField(f) || isDocumentField(f) || isGitRepoField(f) || isGitReposField(f) || isAiModelField(f),
  );
  const fallbackIndex = preferredIndex >= 0 ? preferredIndex : fields.length > 0 ? 0 : -1;
  const foundIndex = activeId ? fields.findIndex((f) => idOf(f.code) === activeId) : -1;
  const activeIndex = foundIndex >= 0 ? foundIndex : fallbackIndex;
  const activeField = activeIndex >= 0 ? fields[activeIndex] : undefined;
  const activeStableId = activeField ? idOf(activeField.code) : null;

  useEffect(() => {
    if (pendingFocusRef.current !== null && pendingFocusRef.current === activeStableId) {
      pendingFocusRef.current = null;
      activeInputRef.current?.focus();
      activeInputRef.current?.select();
    }
  }, [activeStableId]);

  const add = () => {
    let n = fields.length + 1;
    const used = new Set([...fields.map((f) => f.code), ...kept, ...Object.values(ids)]);
    while (used.has(`field_${n}`)) n += 1;
    const newCode = `field_${n}`;
    const schema = { type: "string" };
    pendingFocusRef.current = newCode;
    setActiveId(newCode);
    set([...fields, { code: newCode, title: "", type: "string", options: [], required: false, schema }]);
  };

  const remove = (index: number) => {
    const next = fields.toSpliced(index, 1);
    const neighbor = next[index] ?? next[index - 1];
    setActiveId(neighbor ? idOf(neighbor.code) : null);
    set(next);
  };

  const updateAt = (index: number, next: LaunchField) => {
    const prev = fields[index];
    if (!prev) return;
    if (next.code !== prev.code) {
      const stable = idOf(prev.code);
      setIds((map) => ({ ...map, [next.code]: stable }));
    }
    set(fields.with(index, next));
  };

  const panelId = `${uid}-panel`;
  const activeTabId = activeStableId ? `${uid}-tab-${activeStableId}` : undefined;

  return (
    <fieldset disabled={locked} style={{ display: "contents" }}>
      {error && (
        <div className="nt err" role="alert">
          {error}
        </div>
      )}
      {!fields.length ? (
        <>
          <p className="sub">{empty}</p>
          <div className="rl-foot">
            <Button small onClick={add}>
              <Icon name="plus" /> {t("work.launch.add")}
            </Button>
          </div>
        </>
      ) : (
        <div className="agt-ptabs">
          <div className="agt-ptab-bar" role="tablist">
            {fields.map((f, i) => {
              const stableId = idOf(f.code);
              const tabId = `${uid}-tab-${stableId}`;
              const isActive = i === activeIndex;
              if (isActive) {
                const isNew = !kept.has(f.code);
                const taken = (code: string) => kept.has(code) || fields.some((x, at) => at !== i && x.code === code);
                const displayLen = (f.title || f.code).length;
                return (
                  <div
                    key={stableId}
                    id={tabId}
                    role="tab"
                    aria-selected={true}
                    aria-controls={panelId}
                    className="agt-ptab active"
                    data-code={f.code}
                  >
                    <input
                      ref={activeInputRef}
                      type="text"
                      className="agt-ptab-input"
                      aria-label={t("work.launch.title")}
                      value={f.title}
                      placeholder={f.code}
                      size={Math.max(8, Math.min(34, displayLen + 1))}
                      onChange={(e) => {
                        const title = e.target.value;
                        const schema = withTitle(f.schema, title);
                        const code = isNew ? uniqueCode(title, stableId, taken) : f.code;
                        updateAt(i, { ...f, code, title, schema });
                      }}
                    />
                    {f.required && (
                      <span className="agt-ptab-req" aria-hidden="true">
                        *
                      </span>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={stableId}
                  id={tabId}
                  type="button"
                  role="tab"
                  aria-selected={false}
                  aria-controls={panelId}
                  className="agt-ptab"
                  data-code={f.code}
                  onClick={() => setActiveId(stableId)}
                >
                  <span className="agt-ptab-label">{f.title || f.code}</span>
                  {f.required && (
                    <span className="agt-ptab-req" aria-hidden="true">
                      *
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              className="agt-ptab-add"
              title={t("work.launch.add")}
              aria-label={t("work.launch.add")}
              onClick={add}
            >
              <Icon name="plus" />
            </button>
          </div>
          {activeField && activeStableId && (
            <FieldPanel
              key={activeStableId}
              panelId={panelId}
              tabId={activeTabId}
              field={activeField}
              locked={locked}
              onChange={(next) => updateAt(activeIndex, next)}
              onRemove={() => remove(activeIndex)}
            />
          )}
        </div>
      )}
      <p className="sub">{hint}</p>
    </fieldset>
  );
}

interface PanelProps {
  panelId: string;
  tabId: string | undefined;
  field: LaunchField;
  locked: boolean;
  onChange: (field: LaunchField) => void;
  onRemove: () => void;
}
function FieldPanel({ panelId, tabId, field: f, locked, onChange, onRemove }: PanelProps) {
  const t = useT();
  const setSchema = (schema: LaunchField["schema"]) => onChange({ ...f, schema });
  const selectValue: ParamTypeValue | "" = isMailAccountField(f)
    ? "mail_account"
    : isDocumentField(f)
      ? "document"
      : isGitReposField(f)
        ? "git_repos"
        : isGitRepoField(f)
          ? "git_repo"
          : isAiModelField(f)
            ? "ai_model"
            : (f.type === "lines" || f.type === "string") && isFileParam(f.code, f.schema)
              ? "files"
              : (f.type ?? "");
  return (
    <div id={panelId} role="tabpanel" aria-labelledby={tabId} className="agt-ptab-panel" data-code={f.code}>
      <div className="agt-ptab-top">
        <Labeled label={t("work.launch.type")} className="wk-panel-type">
          {(id) => (
            <select
              id={id}
              value={selectValue}
              disabled={f.type === null && !isGitReposField(f)}
              title={f.type === null && !isGitReposField(f) ? t("work.launch.otherHint") : undefined}
              onChange={(e) => {
                const next = e.target.value;
                if (
                  next === "files" ||
                  next === "mail_account" ||
                  next === "document" ||
                  next === "git_repo" ||
                  next === "git_repos" ||
                  next === "ai_model"
                ) {
                  setSchema(retypedParam(f.schema, next));
                  return;
                }
                const type = LAUNCH_TYPES.find((x) => x === next);
                if (type) setSchema(retypedParam(f.schema, type));
              }}
            >
              {f.type === null && !isGitReposField(f) && <option value="">{t("work.launch.type.other")}</option>}
              {LAUNCH_TYPES.map((x) => (
                <option key={x} value={x}>
                  {t(`work.launch.type.${x}`)}
                </option>
              ))}
              <option value="files">{t("agt.work.type.files")}</option>
              <option value="mail_account">{t("agt.work.type.mailAccount")}</option>
              <option value="document">{t("agt.work.type.document")}</option>
              <option value="git_repo">{t("agt.work.type.gitRepo")}</option>
              <option value="git_repos">{t("agt.work.type.gitRepos")}</option>
              <option value="ai_model">{t("agt.work.type.aiModel")}</option>
            </select>
          )}
        </Labeled>
        <label className="wk-check wk-panel-req">
          <input type="checkbox" checked={f.required} onChange={() => onChange({ ...f, required: !f.required })} />{" "}
          {t("work.launch.required")}
        </label>
        <div className="wk-panel-remove">
          <IconButton icon="x" label={t("work.launch.remove", { name: f.title || f.code })} onClick={onRemove} />
        </div>
      </div>
      {f.type === "choice" &&
        !isMailAccountField(f) &&
        !isDocumentField(f) &&
        !isGitRepoField(f) &&
        !isAiModelField(f) && (
          <Choices value={f.options} onChange={(options) => setSchema(withOptions(f.schema, options))} />
        )}
      {(f.type !== null || isGitReposField(f)) && (
        <DefaultCell
          field={f}
          locked={locked}
          onChange={(nextDefault) => setSchema(withDefault(f.schema, nextDefault))}
          onSchemaChange={setSchema}
        />
      )}
    </div>
  );
}

function DefaultCell({
  field: f,
  locked,
  onChange,
  onSchemaChange,
}: {
  field: LaunchField;
  locked: boolean;
  onChange: (value: unknown) => void;
  onSchemaChange: (schema: FieldSchema) => void;
}) {
  const t = useT();
  const [typedNum, setTypedNum] = useState<string | null>(null);
  const current = f.schema.default;
  const files = isFileParam(f.code, f.schema);
  const multiline = f.type === "string" && isMultilineParam(f.code, f.schema, current);
  const examples = schemaFileExamples(f.schema);
  const knownPaths = useKnownSkillPaths(examples);
  const isMail = isMailAccountField(f);
  const isDocument = isDocumentField(f);
  const isGitRepo = isGitRepoField(f);
  const isGitRepos = isGitReposField(f);
  const isAiModel = isAiModelField(f);

  if (isMail && (f.type === "string" || f.type === "choice")) {
    return (
      <Labeled label={t("agt.work.default")} className="wk-panel-full">
        {(id) => (
          <MailAccountDefaultSelect
            id={id}
            schema={f.schema}
            value={typeof current === "string" ? current : ""}
            onChange={(next, liveItems) => onSchemaChange(withLiveDefault(f.schema, next, liveItems))}
          />
        )}
      </Labeled>
    );
  }

  if (isDocument && (f.type === "string" || f.type === "choice")) {
    return (
      <Labeled label={t("agt.work.default")} className="wk-panel-full">
        {(id) => (
          <DocumentDefaultSelect
            id={id}
            schema={f.schema}
            value={typeof current === "string" ? current : ""}
            onChange={(next, liveItems) => onSchemaChange(withLiveDefault(f.schema, next, liveItems))}
          />
        )}
      </Labeled>
    );
  }

  if (isGitRepo && (f.type === "string" || f.type === "choice")) {
    return (
      <Labeled label={t("agt.work.default")} className="wk-panel-full">
        {(id) => (
          <GitRepoDefaultSelect
            id={id}
            schema={f.schema}
            value={typeof current === "string" ? current : ""}
            onChange={(next, liveItems) => onSchemaChange(withLiveDefault(f.schema, next, liveItems))}
          />
        )}
      </Labeled>
    );
  }

  if (isGitRepos) {
    const selected = Array.isArray(current) ? current.map(String).filter(Boolean) : [];
    return (
      <Labeled label={t("agt.work.default")} className="wk-panel-full">
        {(id) => (
          <GitReposDefaultSelect
            id={id}
            value={selected}
            onChange={(next) => onChange(next.length > 0 ? next : undefined)}
          />
        )}
      </Labeled>
    );
  }

  if (isAiModel && (f.type === "string" || f.type === "choice")) {
    return (
      <Labeled label={t("agt.work.default")} className="wk-panel-full">
        {(id) => (
          <AiModelDefaultSelect
            id={id}
            schema={f.schema}
            value={typeof current === "string" ? current : ""}
            onChange={(next, liveItems) => onSchemaChange(withLiveDefault(f.schema, next, liveItems))}
          />
        )}
      </Labeled>
    );
  }

  return (
    <Labeled label={t("agt.work.default")} className="wk-panel-full">
      {(id) => {
        switch (f.type) {
          case "string": {
            const text = typeof current === "string" ? current : "";
            if (files) {
              const allEntries = parsePathList(text);
              const { files: selectedFiles, texts } = splitSkillEntries(allEntries, knownPaths);
              return (
                <>
                  <SkillFilesPicker
                    selected={allEntries}
                    disabled={locked}
                    schemaExamples={examples}
                    onChange={(next) => onChange(next.length ? formatPathList(next) : undefined)}
                  />
                  <SkillTextLinesInput
                    id={id}
                    value={texts}
                    disabled={locked}
                    placeholder={t("agt.work.skillsTextPlaceholder")}
                    onChange={(nextTexts) => {
                      const merged = [...selectedFiles, ...nextTexts];
                      onChange(merged.length ? formatPathList(merged) : undefined);
                    }}
                  />
                </>
              );
            }
            if (multiline) {
              return (
                <textarea
                  id={id}
                  rows={8}
                  className="wk-default-textarea"
                  value={text}
                  placeholder={t("agt.work.defaultNone")}
                  onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
                />
              );
            }
            return (
              <input
                id={id}
                type="text"
                value={text}
                placeholder={t("agt.work.defaultNone")}
                onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
              />
            );
          }
          case "integer":
          case "number": {
            const shownNum = typeof current === "number" ? String(current) : "";
            return (
              <input
                id={id}
                type="number"
                step={f.type === "integer" ? 1 : "any"}
                min={f.schema.minimum}
                max={f.schema.maximum}
                placeholder={t("agt.work.defaultNone")}
                value={typedNum ?? shownNum}
                onBlur={() => setTypedNum(null)}
                onChange={(e) => {
                  const raw = e.target.value;
                  setTypedNum(raw);
                  if (raw.trim() === "") {
                    onChange(undefined);
                    return;
                  }
                  const parsed = f.type === "integer" ? Number.parseInt(raw, 10) : Number(raw);
                  if (Number.isFinite(parsed)) onChange(parsed);
                }}
              />
            );
          }
          case "boolean": {
            const sel = current === true ? "true" : current === false ? "false" : "";
            return (
              <select
                id={id}
                value={sel}
                onChange={(e) => {
                  if (e.target.value === "true") onChange(true);
                  else if (e.target.value === "false") onChange(false);
                  else onChange(undefined);
                }}
              >
                <option value="">{t("agt.common.none")}</option>
                <option value="true">{t("agt.common.yes")}</option>
                <option value="false">{t("agt.common.no")}</option>
              </select>
            );
          }
          case "choice": {
            const sel = typeof current === "string" ? current : "";
            return (
              <select
                id={id}
                value={sel}
                onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
              >
                <option value="">{t("agt.common.none")}</option>
                {sel !== "" && !f.options.includes(sel) && <option value={sel}>{sel}</option>}
                {f.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            );
          }
          case "lines": {
            const list = Array.isArray(current) ? current.map(String) : [];
            if (files) {
              const { files: selectedFiles, texts } = splitSkillEntries(list, knownPaths);
              return (
                <>
                  <SkillFilesPicker
                    selected={list}
                    disabled={locked}
                    schemaExamples={examples}
                    onChange={(next) => onChange(next.length ? next : undefined)}
                  />
                  <SkillTextLinesInput
                    id={id}
                    value={texts}
                    disabled={locked}
                    placeholder={t("agt.work.skillsTextPlaceholder")}
                    onChange={(nextTexts) => {
                      const merged = [...selectedFiles, ...nextTexts];
                      onChange(merged.length ? merged : undefined);
                    }}
                  />
                </>
              );
            }
            return (
              <LinesInput
                id={id}
                value={list}
                bad={false}
                unique={false}
                onChange={(next) => onChange(next.length ? next : undefined)}
              />
            );
          }
          default:
            return null;
        }
      }}
    </Labeled>
  );
}

function Labeled({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={className ? `wk-cell ${className}` : "wk-cell"}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

/** Значения списка. */
function Choices({ value, onChange }: { value: readonly string[]; onChange: (options: string[]) => void }) {
  const t = useT();
  return (
    <Labeled label={t("work.launch.options")} className="wk-panel-full">
      {(id) => <LinesInput id={id} value={value} bad={!value.length} unique onChange={onChange} />}
    </Labeled>
  );
}

function MailAccountDefaultSelect({
  id,
  schema,
  value,
  onChange,
}: {
  id: string;
  schema: FieldSchema;
  value: string;
  onChange: (value: string | undefined, liveItems: readonly { id: string; label: string }[]) => void;
}) {
  const t = useT();
  const { accounts, isPending } = useMailAccounts();
  const liveItems = accounts.map((acc) => ({
    id: acc.id,
    label: acc.login ? `${acc.name} (${acc.login})` : acc.name,
  }));
  const hasSelected = value !== "" && liveItems.some((item) => item.id === value);
  return (
    <>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value, liveItems)}
      >
        <option value="">{t("agt.common.none")}</option>
        {value !== "" && !hasSelected && <option value={value}>{fallbackOptionLabel(schema, value)}</option>}
        {liveItems.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      {!isPending && accounts.length === 0 && (
        <small className="sub agt-default-hint">{t("agt.work.noMailAccountsHint")}</small>
      )}
    </>
  );
}

function DocumentDefaultSelect({
  id,
  schema,
  value,
  onChange,
}: {
  id: string;
  schema: FieldSchema;
  value: string;
  onChange: (value: string | undefined, liveItems: readonly { id: string; label: string }[]) => void;
}) {
  const t = useT();
  const { items: documents } = useDocumentsList();
  const liveItems = documents.map((d) => ({
    id: d.id,
    label: d.name ? `${d.name} (${d.id})` : d.id,
  }));
  const hasSelected = value !== "" && liveItems.some((item) => item.id === value);
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value, liveItems)}
    >
      <option value="">{t("agt.common.none")}</option>
      {value !== "" && !hasSelected && <option value={value}>{fallbackOptionLabel(schema, value)}</option>}
      {liveItems.map((item) => (
        <option key={item.id} value={item.id}>
          {item.label}
        </option>
      ))}
    </select>
  );
}

function GitRepoDefaultSelect({
  id,
  schema,
  value,
  onChange,
}: {
  id: string;
  schema: FieldSchema;
  value: string;
  onChange: (value: string | undefined, liveItems: readonly { id: string; label: string }[]) => void;
}) {
  const t = useT();
  const { repoOptions, isPending } = useGitAccounts();
  const liveItems = repoOptions.map((item) => ({ id: item.id, label: item.label }));
  const hasSelected = value !== "" && liveItems.some((item) => item.id === value);
  return (
    <>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value, liveItems)}
      >
        <option value="">{t("agt.common.none")}</option>
        {value !== "" && !hasSelected && <option value={value}>{fallbackOptionLabel(schema, value)}</option>}
        {liveItems.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      {!isPending && liveItems.length === 0 && (
        <small className="sub agt-default-hint">{t("agt.work.noGitAccountsHint")}</small>
      )}
    </>
  );
}

function GitReposDefaultSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const t = useT();
  const { repoOptions, isPending } = useGitAccounts();
  const known = new Set(repoOptions.map((o) => o.id));
  const extra = value.filter((v) => !known.has(v)).map((v) => ({ id: v, label: v }));
  const options = [...repoOptions, ...extra];
  const toggle = (itemId: string) => {
    const next = value.includes(itemId) ? value.filter((v) => v !== itemId) : [...value, itemId];
    onChange(next);
  };
  return (
    <>
      {options.length > 0 && (
        <div className="sf-multi" id={id}>
          {options.map((opt) => (
            <label className="chk" key={opt.id}>
              <input type="checkbox" checked={value.includes(opt.id)} onChange={() => toggle(opt.id)} /> {opt.label}
            </label>
          ))}
        </div>
      )}
      {!isPending && repoOptions.length === 0 && (
        <small className="sub agt-default-hint">{t("agt.work.noGitAccountsHint")}</small>
      )}
    </>
  );
}

function AiModelDefaultSelect({
  id,
  schema,
  value,
  onChange,
}: {
  id: string;
  schema: FieldSchema;
  value: string;
  onChange: (value: string | undefined, liveItems: readonly { id: string; label: string }[]) => void;
}) {
  const t = useT();
  const { accounts, isPending } = useAiAccounts();
  const liveItems = buildAiModelOptions(accounts).map((opt) => ({ id: opt.value, label: opt.label }));
  const hasSelected = value !== "" && liveItems.some((item) => item.id === value);
  const options =
    value !== "" && !hasSelected
      ? [...liveItems, { id: value, label: formatAiModelLabel(value, accounts) || fallbackOptionLabel(schema, value) }]
      : liveItems;
  const pick = (itemId: string) => {
    onChange(value === itemId ? undefined : itemId, liveItems);
  };
  return (
    <>
      {options.length > 0 && (
        <div className="sf-multi" id={id} role="radiogroup">
          {options.map((item) => (
            <label className="chk" key={item.id}>
              <input type="checkbox" checked={value === item.id} onChange={() => pick(item.id)} /> {item.label}
            </label>
          ))}
        </div>
      )}
      {!isPending && liveItems.length === 0 && (
        <small className="sub agt-default-hint">{t("agt.work.noAiAccountsHint")}</small>
      )}
    </>
  );
}
