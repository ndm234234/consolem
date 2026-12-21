import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { schedulesQuery } from "../../core/schedules";
import { modelOf } from "../../core/units/modelOf";
import { asFields } from "../../form/schema";
import { takesNew } from "../../form/storage/archive";
import { useFieldText } from "../../form/useFieldText";
import { useValueText } from "../../form/useValueText";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { BulkField, BulkSelect } from "./BulkField";
import { setChange, useBulk } from "./draft";
import { hasField } from "./fields";
import { useSetScope } from "./Scope";
import { tally } from "./scopeOf";
import { useReplicaSources } from "./useReplicaSources";
import { useArchives, useDetectors } from "./useSelected";

interface Props {
  units: readonly Unit[];
}
const useFields = (units: readonly Unit[]) =>
  asFields(useSystem().kinds.get(units[0]?.kind ?? "")?.schema).properties ?? {};

/** Оставить правке камеры одной модели. */
function Models({ models }: { models: readonly [string, number][] }) {
  const t = useT();
  const set = useSetScope();
  return (
    <div className="bk-keep">
      {models.map(([model, n]) => (
        <Button
          small
          key={model}
          title={t("bulk.onlyModelHint")}
          onClick={() => set(model ? { kind: "camera", model } : { kind: "camera" })}
        >
          {t("bulk.onlyModel", { model: model || t("bulk.noModel"), n })}
        </Button>
      ))}
    </div>
  );
}

/** Видео: только у камер одной модели, у других моделей значения другие. */
export function VideoTab({ units }: Props) {
  const t = useT();
  const { res, fps } = useFields(units);
  const models = tally(units, modelOf);
  if (models.length > 1)
    return (
      <Card title={t("bulk.tab.video")}>
        <div className="nt">{t("bulk.oneModel", { n: models.length })}</div>
        <Models models={models} />
      </Card>
    );
  const options = units
    .map((u) => u.properties["resOptions"])
    .map((list) => (Array.isArray(list) ? list.filter((x) => typeof x === "string") : []))
    .reduce((a, b) => a.filter((x) => b.includes(x)));
  return (
    <Card title={t("bulk.tab.video")}>
      <div className="g">
        {res && (
          <BulkField
            units={units}
            name="res"
            title={t("bulk.res")}
            schema={{ ...res, ...(options.length && { enum: options }) }}
          />
        )}
        {fps && <BulkField units={units} name="fps" title={t("bulk.fps")} schema={fps} />}
      </div>
      <p className="sub">{t("bulk.oneModelNote", { model: models[0]?.[0] || t("bulk.noModel") })}</p>
    </Card>
  );
}

// Резерв — только у дополнительных хранилищ
const GROUP_MODES = ["none", "always", "motion", "sched", "replica"];

/** Архив и режим записи. */
export function ArchiveTab({ units }: Props) {
  const t = useT();
  const valueText = useValueText();
  const fieldText = useFieldText();
  const system = useSystem();
  const values = useBulk((s) => s.change.values);
  const archives = useArchives();
  const schedules = useQuery({ ...schedulesQuery, enabled: system.can("listSchedules") }).data ?? [];
  const { recordMode: mode, archiveId, preRecordSec, recordScheduleId } = useFields(units);
  const total = units.length;
  const replicas = useReplicaSources(units, archives);
  // Хранилище сервера — только его камерам; у сетевого сервера нет
  const fits = (a: Unit) =>
    units.filter(({ domainId, properties: { serverId } }) =>
      a.parentId === null ? a.domainId === domainId : !serverId || serverId === a.parentId,
    ).length;
  const names = new Map(archives.map((a) => [a.uid, a.name]));
  // «none» хранилища не снимает: камера ждёт своего правила. Записи нет, если нет и хранилища
  const stored =
    values["archiveId"] === undefined ? units.some((u) => u.properties["archiveId"]) : values["archiveId"] !== null;
  const BY_RULE = "byRule";
  const modeText = (v: unknown) => (v === BY_RULE ? t("scam.byRule") : valueText(mode ?? {}, v));
  const modeNow = ({ properties: p }: Unit) => {
    const code = p["recordMode"] ?? "none";
    return code === "none" && p["archiveId"] ? BY_RULE : code;
  };
  return (
    <Card title={t("bulk.archive")}>
      <div className="g">
        {archiveId && (
          <BulkSelect
            units={units}
            name="archiveId"
            label={t("bulk.archive.label")}
            said={(v) => (typeof v === "string" ? (names.get(v) ?? v) : t("bulk.notSet"))}
            options={[
              { value: null, label: t("bulk.noArchive") },
              ...archives.filter(takesNew).flatMap(({ uid, name, ...a }) => {
                const n = fits({ uid, name, ...a });
                return n ? [{ value: uid, label: n < total ? t("bulk.archive.fits", { name, n, total }) : name }] : [];
              }),
            ]}
          />
        )}
        {mode && (
          <BulkSelect
            units={units}
            name="recordMode"
            label={t("bulk.archive.mode")}
            said={modeText}
            now={modeNow}
            options={GROUP_MODES.filter((m) => mode.enum?.includes(m) && (m !== "sched" || schedules.length)).map(
              (m) => ({
                value: m,
                label: modeText(m === "none" && stored ? BY_RULE : m),
                disabled: m === "replica" && !replicas.byEdge,
              }),
            )}
          />
        )}
        {values["recordMode"] === "sched" && (
          <BulkSelect
            units={units}
            name="recordScheduleId"
            label={fieldText.label("recordScheduleId", recordScheduleId)}
            said={(v) => schedules.find((s) => s.id === v)?.name ?? "—"}
            options={schedules.map((s) => ({ value: s.id, label: s.name }))}
          />
        )}
        {preRecordSec && units.some((u) => hasField(system, u, "preRecordSec")) && (
          <BulkField units={units} name="preRecordSec" title={t("bulk.archive.pre")} schema={preRecordSec} />
        )}
      </div>
      <p className="sub">
        {t("bulk.archiveNote")} {replicas.n < total && t("bulk.noReplica", { n: replicas.n, total })}
      </p>
    </Card>
  );
}

/** Детекторы: какие есть и какой добавить всем камерам одной модели. */
export function DetectorTab({ units }: Props) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const fieldText = useFieldText();
  const added = useBulk((s) => s.change.addDetector);
  const uids = new Set(units.map((u) => u.uid));
  const own = useDetectors().filter((d) => uids.has(d.parentId ?? ""));
  const det = [...system.kinds.values()].find(
    (k) => isOf(system, k.kind, "vms.detector/1") && k.createParents?.includes(units[0]?.kind ?? ""),
  );
  const schema = asFields(det?.schema).properties?.["detectorKind"] ?? {};
  const nameOf = (code: string) => fieldText.value(schema, code);
  const models = tally(units, modelOf);
  const list = tally(own, (d) => String(d.properties["detectorKind"])).map(([code, n]) => `${nameOf(code)} ×${n}`);
  const have = (
    <p className="sub">{list.length ? t("bulk.det.have", { list: list.join(" · ") }) : t("bulk.det.none")}</p>
  );
  if (models.length > 1)
    return (
      <Card title={t("bulk.tab.det")}>
        <div className="nt">{t("bulk.det.models", { n: models.length })}</div>
        <Models models={models} />
        {have}
      </Card>
    );
  const without = units.filter(
    (u) => !own.some((d) => d.parentId === u.uid && d.properties["detectorKind"] === added?.code),
  );
  const codes = (schema.enum ?? []).filter((c): c is string => typeof c === "string" && c !== "other");
  return (
    <Card title={t("bulk.tab.det")}>
      <div className="g">
        {det && system.can("createUnits") && (
          <div className={added ? "bk-set" : undefined}>
            <label htmlFor={id}>{t("bulk.det.add")}</label>
            <select
              id={id}
              value={added?.code ?? ""}
              onChange={({ target: { value: code } }) =>
                setChange({ addDetector: code ? { kind: det.kind, code, name: nameOf(code) } : null })
              }
            >
              <option value="">{t("bulk.keep")}</option>
              {codes.map((code) => (
                <option key={code} value={code}>
                  {nameOf(code)}
                </option>
              ))}
            </select>
            {added && <div className="bk-hint">{t("bulk.det.lack", { n: without.length, total: units.length })}</div>}
          </div>
        )}
      </div>
      {have}
      <p className="sub">{t("bulk.det.note")}</p>
    </Card>
  );
}
