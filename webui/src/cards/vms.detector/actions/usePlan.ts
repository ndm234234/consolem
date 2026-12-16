import { useQueryClient } from "@tanstack/react-query";
import { runUnitAction } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { isRecord } from "../../../core/draft/draft";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allUnits, unitsByIds } from "../../../core/units/lists";
import { unitQuery } from "../../../core/units/queries";
import type { Values } from "../../../form/detectors/family";
import type { Passing } from "../../../form/detectors/passField";
import { factsOf, useFieldChecks } from "../../../form/detectors/useFieldChecks";
import { asFields, refOf, solve } from "../../../form/schema";
import { serverOf } from "../MainFields";
import { copyChange, fieldsOf, type GroupId } from "./plan";
import { useRows, ZONES, type Place, type Row } from "./useRows";
import { uuid } from "../../../core/uuid";

export type Mode = "all" | "visual" | "config";
/** Сколько детекторов план читает сразу, как в старой (DAC_STEP) */
const STEP = 16;

/** Что изменится у одного детектора. */
export interface Target {
  unit: Unit;
  rows: Row[];
  /** Что не перейдёт и почему */
  skip: string[];
  patch: Record<string, unknown>;
}
export interface Plan {
  targets: Target[];
  /** Детекторы, которые консоль не прочла */
  unread: { unit: Unit; reason: string }[];
}
export interface Progress {
  done: number;
  total: number;
}
/** Окно ещё открыто и куда сообщать о ходе чтения. */
export interface Watch {
  alive: () => boolean;
  onProgress: (p: Progress) => void;
}

/** Чтение детекторов и план обоих окон. */
export function useActionPlan() {
  const client = useQueryClient();
  const system = useSystem();
  const text = useText();
  const problemText = useProblemText();
  const rowsOf = useRows();
  const { whyText, newChecks } = useFieldChecks();

  const fresh = (uid: string) => client.query({ ...unitQuery(uid), staleTime: 0 });
  const schemaOf = (unit: Unit) => solve(asFields(system.kinds.get(unit.kind)?.schema), unit.properties);
  // Камера и сервер одни у многих детекторов: их отдаёт кэш
  const cameraOf = async (unit: Unit) => (unit.parentId ? client.query(unitQuery(unit.parentId)) : null);
  const serverAt = async (unit: Unit, camera: Unit | null) => {
    const uid = serverOf(unit, camera);
    return uid === null ? null : client.query(unitQuery(uid));
  };
  /** Потоки камеры: их называют поток и число сканирующих окон. */
  const streamsFor = async (fields: readonly string[], camera: Unit | null) =>
    camera && (fields.includes("stream") || fields.includes("scanWindow"))
      ? client.query({
          queryKey: ["units", "streams", camera.uid],
          staleTime: 10_000,
          queryFn: () => allUnits({ parentId: camera.uid, implements: "vms.stream/1" }),
        })
      : [];
  /** Имена объектов, на которые ссылаются поля. */
  const namesOf = async (unit: Unit, fields: readonly string[], values: readonly Values[]) => {
    const props = schemaOf(unit).properties ?? {};
    const ids = fields
      .filter((f) => refOf(props[f] ?? {}))
      .flatMap((f) => values.flatMap((v) => v[f]))
      .filter((v): v is string => typeof v === "string" && v !== "");
    const list = ids.length ? await unitsByIds([...new Set(ids)], system.limits.idsMax) : [];
    return new Map(list.map((u) => [u.uid, u.name]));
  };

  /** Что вернёт сброс: команда defaults ничего не меняет, а называет записанные поля. */
  const readDefaults = async (uid: string, mode: Mode) => {
    const [unit, answer] = await Promise.all([
      fresh(uid),
      runUnitAction(uid, "defaults", { idempotencyKey: uuid(), params: { mode } }),
    ]);
    const result = "result" in answer && isRecord(answer.result) ? answer.result["properties"] : null;
    const fields = isRecord(result) ? Object.keys(result) : [];
    const camera = await cameraOf(unit);
    const [streams, server, names] = await Promise.all([
      streamsFor(fields, camera),
      fields.includes("processor") ? serverAt(unit, camera) : null,
      namesOf(unit, fields, [unit.properties]),
    ]);
    const place: Place = { unit, schema: schemaOf(unit), streams, server, names };
    return { place, fields };
  };
  const resetRows = ({ place, fields }: Awaited<ReturnType<typeof readDefaults>>): Row[] => {
    const { properties } = place.unit;
    const left = Object.fromEntries(Object.entries(properties).filter(([name]) => !fields.includes(name)));
    return rowsOf(place, properties, left, fields);
  };

  /** Прочитать пачками и собрать план. Окно закрыли — null: чтение кончается на этой пачке. */
  const collect = async (
    units: readonly Unit[],
    { alive, onProgress }: Watch,
    one: (unit: Unit) => Promise<Target>,
  ): Promise<Plan | null> => {
    const plan: Plan = { targets: [], unread: [] };
    for (let i = 0; i < units.length; i += STEP) {
      const part = await Promise.all(
        units.slice(i, i + STEP).map(async (unit) => {
          try {
            return await one(unit);
          } catch (e) {
            return { unit, reason: problemText(e) };
          }
        }),
      );
      if (!alive()) return null;
      for (const got of part)
        if ("reason" in got) plan.unread.push(got);
        else plan.targets.push(got);
      onProgress({ done: Math.min(i + STEP, units.length), total: units.length });
    }
    return plan;
  };

  const resetPlan = (units: readonly Unit[], mode: Mode, watch: Watch) =>
    collect(units, watch, async ({ uid }) => {
      // Источник тоже читается заново: таблица окна могла устареть
      const read = await readDefaults(uid, mode);
      const rows = resetRows(read);
      const isShown = (f: string) => rows.some((r) => r.field === (ZONES.includes(f) ? "zone" : f));
      const patch = Object.fromEntries(read.fields.filter(isShown).map((f) => [f, null]));
      return { unit: read.place.unit, rows, skip: [], patch };
    });

  const copyPlan = async (source: Unit, groups: ReadonlySet<GroupId>, units: readonly Unit[], watch: Watch) => {
    const from = await fresh(source.uid);
    const schema = schemaOf(from);
    const fields = fieldsOf(groups);
    const mine = await streamsFor(fields, await cameraOf(from));
    const checks = newChecks((name) => schema.properties?.[name]);
    return collect(units, watch, async ({ uid }) => {
      const unit = await fresh(uid);
      const camera = await cameraOf(unit);
      const [server, streams] = await Promise.all([serverAt(unit, camera), streamsFor(fields, camera)]);
      const own = schemaOf(unit);
      const passing: Passing = {
        server: factsOf(server ?? undefined),
        sameDomain: unit.domainId === from.domainId,
        from: mine,
        to: streams,
      };
      const change = await copyChange(
        fields,
        { values: from.properties, schema },
        { values: unit.properties, schema: own },
        passing,
        checks,
      );
      const names = await namesOf(unit, change.fields, [unit.properties, change.after]);
      const place: Place = { unit, schema: own, streams, server, names };
      const labelOf = (f: string) => text((own.properties?.[f] ?? schema.properties?.[f])?.["x-label"]) || f;
      return {
        unit,
        rows: rowsOf(place, unit.properties, change.after, change.fields),
        skip: change.skip.map((s) => `${labelOf(s.field)}: ${whyText(s.why)}`),
        patch: change.patch,
      };
    });
  };
  return { readDefaults, resetRows, resetPlan, copyPlan };
}
