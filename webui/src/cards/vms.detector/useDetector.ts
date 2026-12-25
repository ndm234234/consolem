import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getCreatable } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { isRecord, same, shown } from "../../core/draft/draft";
import {
  addSteps,
  drafts as store,
  dropEdits,
  dropSteps,
  editUnit,
  replaceStep,
  useDrafts,
  type DraftStep,
} from "../../core/draft/drafts";
import { setOwnSteps } from "../../core/draft/ownStep";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { canEditField, isOf, isWritable } from "../../core/kinds/abilities";
import type { System } from "../../core/kinds/system";
import { useSystem } from "../../core/kinds/SystemProvider";
import { childrenQuery } from "../../core/units/queries";
import { familyOf, optionsOf, type Settings } from "../../form/detectors/family";
import type { Sub, SubRules } from "../../form/detectors/shapes";
import { newSubdetector } from "../../form/detectors/zones";
import { subAddText } from "./subAddText";
import { asFields, type FieldSchema } from "../../form/schema";
import { draftValues } from "../../form/useUnitSchema";
import { toast } from "../../ui/toasts";

const NONE: readonly DraftStep[] = [];
const REMOVE = "deleteSubdetector";
const UNDO_SECS = 10;

/** Сервер сливает объекты по полям: поле, которого больше нет, уходит как null. */
function withLost(value: unknown, saved: unknown): unknown {
  if (!isRecord(value) || !isRecord(saved)) return value;
  return { ...Object.fromEntries(Object.keys(saved).map((name) => [name, null])), ...value };
}

/** Потоки камеры для списка «Поток»: основной — первым, он и действует, пока поток не выбрали. */
export const streamsOf = (system: System, parts: readonly Unit[]) =>
  parts
    .filter((u) => isOf(system, u.kind, "vms.stream/1"))
    .map((u) => ({ id: String(u.properties["streamId"]), name: u.name }))
    .toSorted((a, b) => Number(b.id === "main") - Number(a.id === "main"));

const isShown = (schema: FieldSchema, name: string) => {
  const p = schema.properties?.[name];
  return p !== undefined && !p["x-hidden"];
};

/** Настройки детектора: объект с черновиком поверх. */
export function useSettings(unit: Unit, schema: FieldSchema, camera: Unit | null): Settings {
  const text = useText();
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const parts = useQuery({ ...childrenQuery(camera?.uid ?? ""), enabled: camera !== null }).data ?? [];
  const values = draftValues(unit, draft);
  const option = camera && optionsOf(camera).find((o) => o.template === values["template"]);
  return {
    family: familyOf(values),
    values,
    builtin: values["builtin"] === true,
    option: option ?? null,
    domainId: unit.domainId ?? null,
    streams: streamsOf(system, parts),
    open: (name) => canEditField(system, unit, name),
    has: (name) => isShown(schema, name),
    label: (name) => text(schema.properties?.[name]?.["x-label"]) || name,
    set: (name, value, byDefault) => {
      const implied = byDefault !== undefined && (unit.properties[name] ?? null) === null && same(value, byDefault);
      editUnit(unit, ["properties", name], implied ? undefined : withLost(value, unit.properties[name]));
    },
  };
}

/** Поддетекторы: объекты сервера и новые из черновика. */
export function useSubs(unit: Unit) {
  const t = useT();
  const text = useText();
  const system = useSystem();
  const [removing, setRemoving] = useState<string | null>(null);
  const drafts = useDrafts((s) => s.drafts);
  const steps = useDrafts((s) => s.steps[unit.uid]) ?? NONE;
  const children = useQuery(childrenQuery(unit.uid)).data ?? [];
  const leaving = steps.filter((s) => s.op === REMOVE);
  const units = children.filter(
    (u) => isOf(system, u.kind, "vms.subdetector/1") && !leaving.some((s) => s.item.uid === u.uid),
  );
  const saved = units.map((u): Sub => {
    const draft = drafts[u.uid];
    const own = asFields(system.kinds.get(u.kind)?.schema);
    return {
      id: u.uid,
      name: String(shown(u, draft, ["name"])),
      values: draftValues(u, draft),
      fresh: false,
      open: (name) => !isShown(own, name) || canEditField(system, u, name),
      canName: system.can("patchUnit") && isWritable(u, "name"),
      set: (name, value) => editUnit(u, ["properties", name], value),
      rename: (name) => editUnit(u, ["name"], name),
      remove: () => setRemoving(u.uid),
    };
  });
  const subName = (code: unknown) =>
    text(kindSchema.properties?.["subdetectorKind"]?.["x-enum-labels"]?.[String(code)]) || String(code);
  const stepOf = (n: number, kind: string, name: string, properties: Record<string, unknown>): DraftStep => ({
    owner: unit.uid,
    step: n,
    op: "createUnits",
    item: { uid: unit.uid, createUnit: { kind, parentId: unit.uid, name, properties } },
    label: t("det.sub.step", { name }),
    result: subAddText(t, subName(properties["subdetectorKind"]), properties),
  });
  const fresh = steps.flatMap((step): Sub[] => {
    const create = step.item.createUnit;
    if (!create || !isOf(system, create.kind, "vms.subdetector/1")) return [];
    const { kind, name = "", properties } = create;
    return [
      {
        id: `new:${step.step}`,
        name,
        values: properties,
        fresh: true,
        open: () => true,
        canName: true,
        set: (field, value) => replaceStep(step, stepOf(step.step, kind, name, { ...properties, [field]: value })),
        rename: (next) => replaceStep(step, stepOf(step.step, kind, next, properties)),
        remove: () => dropSteps([step]),
      },
    ];
  });

  // Какие поддетекторы бывают у этого детектора, говорит сервер
  const offer = useQuery({
    queryKey: ["creatable", unit.uid, "sub", unit.version],
    enabled: system.can("getCreatable"),
    queryFn: async () => (await getCreatable(unit.uid)).items,
  }).data?.find((x) => x.allowed && isOf(system, x.kind, "vms.subdetector/1"));
  const kindSchema = asFields(system.kinds.get(offer?.kind ?? units[0]?.kind ?? "subdet")?.schema);
  const kinds = (asFields(offer?.schema).properties ?? kindSchema.properties)?.["subdetectorKind"]?.enum ?? [];
  const extra = kindSchema.properties?.["extraZones"];
  const rules: SubRules = { extra: extra !== undefined && !extra["x-hidden"], max: extra?.maxItems ?? null };
  return {
    subs: [...saved, ...fresh],
    schema: kindSchema,
    /** Свои области и исключения поддетектора и их предел — из схемы вида */
    rules,
    /** Виды нового поддетектора; пусто — создать нельзя */
    kinds: offer && system.can("createOperation") && system.can("patchUnit") ? kinds.map(String) : [],
    removing,
    endRemoving: () => setRemoving(null),
    /** Удалит «Применить», шагом плана */
    remove: ({ id, name }: Sub, opened: (id: string) => void) => {
      const gone = children.find((u) => u.uid === id);
      if (!gone) return;
      const edits = drafts[id]?.edits ?? [];
      const step = {
        item: { uid: id, delete: true as const },
        version: gone.version,
        label: t("det.sub.removeStep", { name }),
        result: t("cam.stream.willRemove"),
      };
      dropEdits(id);
      setOwnSteps(unit.uid, REMOVE, [...leaving, step]);
      toast(t("det.sub.removed", { name }), {
        label: t("common.undo"),
        secs: UNDO_SECS,
        run: () => {
          const waits = (store.getState().steps[unit.uid] ?? NONE).filter((s) => s.op === REMOVE && s.item.uid === id);
          if (!waits.length) return;
          dropSteps(waits);
          for (const e of edits) editUnit(gone, e.path, e.value);
          opened(id);
        },
      });
    },
    /** Новый — в черновик; ответ — его id */
    create: (code: string, name: string): string => {
      const n = Date.now();
      if (offer) addSteps(unit.uid, [stepOf(n, offer.kind, name, newSubdetector(code))]);
      return `new:${n}`;
    },
  };
}
export type Subs = ReturnType<typeof useSubs>;
