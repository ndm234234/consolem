import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import type { RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { rowsOf } from "../../../form/storage/recording";
import { useT } from "../../../core/i18n/I18n";
import { isRecord } from "../../../core/draft/draft";
import type { FieldSchema } from "../../../form/schema";
import { isPlainEvent } from "../catalog";
import type { EventField } from "../eventFields";
import { markedKinds } from "../kindMarks";
import { useUnitsOf } from "../useUnitsOf";
import { useUnits, useUnitsRead, type RuleWords } from "../words";

// Слова, которые объекты называют сами: свойство объекта и вид, у которого оно есть
const OWN_WORDS: Readonly<Record<string, { kinds: string[]; property: string }>> = {
  "text.word": { kinds: ["eventsrc"], property: "words" },
  "unit.word": { kinds: ["acfa"], property: "unitOptions" },
  "other.template": { kinds: ["camera"], property: "detectorOptions" },
};
// Детекторы, у которых есть своё событие, в «другой вид» не входят
const OWN_EVENT = new Set(["motion", "linecross", "lpr"]);

/** Значение поля выбирают из списка. */
export const hasOptions = (event: string, name: string, p: FieldSchema) =>
  !!p.enum || p.type === "boolean" || !!p["x-ref"] || `${event}.${name}` in OWN_WORDS;

interface Props {
  field: EventField;
  words: RuleWords;
  trigger: RuleTrigger;
  onChange: (value: unknown) => void;
}
interface Option {
  id: string;
  value: unknown;
  label: string;
}
/** Уточнение события списком. */
export function MatchSelect({ field, words, trigger, onChange }: Props) {
  const { name, schema } = field;
  const t = useT();
  const ref = schema["x-ref"];
  const own = OWN_WORDS[`${trigger.event}.${name}`];
  const only = trigger.target?.include.length === 1 ? trigger.target.include[0] : undefined;
  const uid = only && only.area === undefined ? only.uid : undefined;
  const isDetector = !!ref?.implements?.includes("vms.detector/1");
  const isArchive = !!ref?.implements?.includes("vms.archive/1");
  // Под объектом события ищем детекторы; хранилища — по всей системе; список лиц или номеров лежит в другом месте
  const parent = ref?.implements && !isArchive ? uid : undefined;
  const wanted = ref
    ? { ...ref, parent, ...((isDetector || isArchive) && { limit: 1000 }) }
    : own
      ? { kinds: own.kinds }
      : null;
  const found = useUnitsOf(wanted).units;
  const ofCameras = useCameraArchives(isArchive ? trigger : null, words);
  // Детектор — того же вида, что событие. Хранилище: цель — камеры — только их хранилища; сама цель из списка уходит
  const units = isDetector
    ? found.filter((u) => u.properties["detectorKind"] === trigger.event)
    : isArchive
      ? found.filter((u) => u.uid !== uid && (ofCameras === null || ofCameras.has(u.uid)))
      : found;
  const cameras = useUnits(isDetector && !parent ? [...new Set(units.flatMap((u) => u.parentId ?? []))] : []);
  const label = words.fields.label(field);
  const plainEvent = isPlainEvent(trigger.event);

  const options = (): Option[] => {
    if (own) {
      const from = units.some((u) => u.uid === uid) ? units.filter((u) => u.uid === uid) : units;
      const found = new Map(from.flatMap((u) => wordsIn(own.property, u.properties[own.property])));
      return [...found].map(([id, word]) => ({ id, value: id, label: word }));
    }
    if (ref)
      return units.map(({ uid: id, name: detector, parentId }) => {
        const camera = cameras.get(parentId ?? "")?.name;
        return { id, value: id, label: camera ? t("rules.mf.detector", { camera, name: detector }) : detector };
      });
    if (schema.enum)
      return schema.enum.map((v) => {
        const value = words.fields.option(field, v);
        return { id: String(v), value: v, label: plainEvent ? value : t("rules.mf.option", { label, value }) };
      });
    if (field.type !== "bool") return [];
    return [true, false].map((v) => ({ id: String(v), value: v, label: words.fields.option(field, v) }));
  };
  const values = options();
  const now = trigger.match[name];
  const id = typeof now === "string" || typeof now === "number" || typeof now === "boolean" ? String(now) : "";
  // Объект вне списка: другой камеры — по имени, удалённый — «— удалено —»
  const outside = id !== "" && !values.some((v) => v.id === id);
  const read = useUnitsRead(ref && outside ? [id] : []);
  const gone = read.missing.has(id);
  const outsideLabel = gone ? t("rules.sch.gone") : (read.found.get(id)?.name ?? id);
  const any = ref
    ? t("rules.matchAnyM", { label })
    : plainEvent
      ? t("rules.matchAnyPlain")
      : t("rules.matchAnyN", { label });
  const hint = isArchive && words.eventKinds(trigger).some((k) => words.noun([k]) === "camera");
  return (
    <>
      <div className="rl-f">
        <select
          aria-label={label}
          value={id}
          onChange={(e) => onChange(values.find((v) => v.id === e.target.value)?.value)}
        >
          <option value="">{any}</option>
          {values.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label}
            </option>
          ))}
          {outside && (
            <option value={id} disabled={gone}>
              {outsideLabel}
            </option>
          )}
        </select>
      </div>
      {hint && <div className="sub rl-cond-sub">{t("rules.mf.archiveHint")}</div>}
    </>
  );
}

/** Хранилища камер цели события; камер в цели нет — null: список показывает все хранилища. */
function useCameraArchives(trigger: RuleTrigger | null, words: RuleWords): ReadonlySet<string> | null {
  const { limits } = useSystem();
  const target = trigger?.target;
  const cameras =
    trigger && target && !target.fromEvent
      ? words
          .devices(target, trigger.kinds ? markedKinds(trigger.event, trigger.kinds) : words.eventKinds(trigger))
          .filter((u) => words.noun([u.kind]) === "camera")
          .map((u) => u.uid)
      : [];
  const { data } = useQuery({
    queryKey: ["units", "ruleCameraArchives", cameras],
    enabled: cameras.length > 0,
    staleTime: 10_000,
    queryFn: async () => {
      const out = new Set<string>();
      for (let i = 0; i < cameras.length; i += limits.idsMax) {
        const ids = cameras.slice(i, i + limits.idsMax);
        const { items } = await listUnits({ ids: ids.join(","), limit: limits.idsMax });
        for (const u of items) for (const row of rowsOf(u.properties, u)) if (row.archiveId) out.add(row.archiveId);
      }
      return out;
    },
  });
  if (!cameras.length) return null;
  return data ?? new Set();
}

/** Слова из свойства объекта: значение и подпись. */
function wordsIn(property: string, value: unknown): [string, string][] {
  const list: unknown[] = Array.isArray(value) ? value : [];
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return list.filter(isRecord).flatMap((x): [string, string][] => {
    if (property === "words") return [[str(x["msg"]), str(x["msg"])]];
    if (property === "unitOptions") return (Array.isArray(x["events"]) ? x["events"] : []).map((w) => [str(w), str(w)]);
    return OWN_EVENT.has(str(x["kind"])) ? [] : [[str(x["template"]), str(x["name"])]];
  });
}
