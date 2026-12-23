import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown, type Path } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { ChangedAt } from "../../form/ChangedMark";
import { Switch, SwitchNote } from "../../form/Field";
import { pick } from "../../form/FieldList";
import { asFields, type FieldSchema } from "../../form/schema";
import { UnitBadge } from "../../form/UnitBadge";
import { useFieldText } from "../../form/useFieldText";
import { SEND_PATH } from "./sendMode";
import { useSendSwitch } from "./useSendSwitch";
import { useChildList } from "./useChildren";

const at = (name: string): Path => ["properties", name];
export const SWITCH_PATHS: Path[] = ["enabled", "streamsMode", "edgeStorage"].map(at);

/** Микрофон и динамик камеры: первые по списку. */
export function useSound(unit: Unit) {
  const children = useChildList(unit.uid);
  const first = (kind: string) => children.find((c) => c.kind === kind && c.properties["enabled"] !== undefined);
  const mic = first("mic");
  const speaker = first("spk");
  const edits = [
    ...(mic ? [at("enabled"), at("inputType")].map((path) => ({ unit: mic, path })) : []),
    ...(speaker ? [{ unit: speaker, path: at("enabled") }] : []),
  ];
  return { mic, speaker, edits };
}

interface Props {
  unit: Unit;
  schema: FieldSchema;
  editing: boolean;
}
/** Главные переключатели камеры над именем: в первой строке сама камера, во второй — звук и встроенное хранилище. */
export function MainSwitches({ unit, schema, editing }: Props) {
  const { kinds } = useSystem();
  const { mic, speaker } = useSound(unit);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const send = useSendSwitch(unit, schema, shown(unit, draft, SEND_PATH) === "console");
  const has = (name: string) => pick(schema, [name]).length > 0;
  const edge = schema.properties?.["edgeStorage"];
  const row2 = mic ? "mic" : speaker ? "speaker" : "edge";
  const start = (cell: string) => (row2 === cell ? "cm-new" : "");
  return (
    <>
      <UnitBadge unit={unit} />
      <div className={editing ? "cm-grid cm-grid-2" : "cm-grid"}>
        {has("enabled") && <Cell unit={unit} name="enabled" label="cam.enabled" start={true} editing={editing} />}
        {has("streamsMode") && unit.parentId === null && (
          <Cell
            unit={unit}
            name="streamsMode"
            label="cam.send"
            hint="cam.send.hint"
            on="console"
            off="device"
            start={schema.properties?.["streamsMode"]?.default ?? "device"}
            editing={editing}
            className="cm-2"
            onToggle={send.toggle}
          />
        )}
        {mic && (
          <div className={`cm-mic ${start("mic")}`}>
            <Cell unit={mic} name="enabled" label="cam.mic" start={true} editing={editing} />
            <InputType mic={mic} schema={asFields(kinds.get(mic.kind)?.schema)} editing={editing} />
          </div>
        )}
        {speaker && (
          <Cell
            unit={speaker}
            name="enabled"
            label="cam.speaker"
            start={true}
            editing={editing}
            className={start("speaker")}
          />
        )}
        {edge?.type === "boolean" && (
          <Cell
            unit={unit}
            name="edgeStorage"
            label="cam.edge"
            start={edge.default ?? false}
            editing={editing}
            className={start("edge")}
          />
        )}
      </div>
      {send.question}
      <hr className="cm-hr" />
    </>
  );
}

interface CellProps {
  unit: Unit;
  name: string;
  label: MessageKey;
  hint?: MessageKey;
  on?: unknown;
  off?: unknown;
  /** Значение, пока его нет на сервере */
  start: unknown;
  editing: boolean;
  className?: string;
  /** Переключить не сразу: сначала вопрос */
  onToggle?: () => void;
}
function Cell({
  unit,
  name,
  label,
  hint,
  on = true,
  off = false,
  start,
  editing: open,
  className = "",
  onToggle,
}: CellProps) {
  const editing = open && isWritable(unit, name);
  const t = useT();
  const id = useId();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const value = shown(unit, draft, at(name)) ?? start;
  return (
    <div className={`cm-c ${editing ? "" : "cm-ro"} ${className}`}>
      <Switch
        on={value === on}
        labelId={id}
        noteId={`${id}note`}
        disabled={!editing}
        title={hint && t(hint)}
        onChange={onToggle ?? (() => editUnit(unit, at(name), value === on ? off : on))}
      />
      <span>
        <span id={id}>{t(label)}</span>
        <SwitchNote id={`${id}note`}>
          <ChangedAt unit={unit} path={at(name)} />
        </SwitchNote>
      </span>
    </div>
  );
}

/** Микрофонный или линейный вход. */
function InputType({ mic, schema, editing: open }: { mic: Unit; schema: FieldSchema; editing: boolean }) {
  const editing = open && isWritable(mic, "inputType");
  const fieldText = useFieldText();
  const id = useId();
  const draft = useDrafts((s) => s.drafts[mic.uid]);
  const p = schema.properties?.["inputType"];
  if (!p?.enum) return null;
  const saved = shown(mic, draft, at("inputType")) ?? p.default;
  const value = typeof saved === "string" ? saved : "";
  return (
    <div className="cm-sel">
      <label htmlFor={editing ? id : undefined}>
        {fieldText.label("inputType", p)}
        <ChangedAt unit={mic} path={at("inputType")} />
      </label>
      {editing ? (
        <select id={id} value={value} onChange={(e) => editUnit(mic, at("inputType"), e.target.value)}>
          {p.enum.map((x) => (
            <option key={x} value={x}>
              {fieldText.value(p, x)}
            </option>
          ))}
        </select>
      ) : (
        <span>{fieldText.value(p, value)}</span>
      )}
    </div>
  );
}
