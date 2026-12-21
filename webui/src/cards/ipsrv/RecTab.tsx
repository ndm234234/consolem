import { compareText } from "../../core/i18n/compare";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { listUnits } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { schedulesQuery } from "../../core/schedules";
import { EditSections, type EditSection } from "../../form/EditSections";
import { useNames } from "../../form/RefField";
import { alarmAfter } from "../../form/storage/alarmArchive";
import { takesNew } from "../../form/storage/archive";
import { EdgeStorage } from "../../form/storage/EdgeStorage";
import { isRecordMode, modeWord, rowsOf } from "../../form/storage/recording";
import { useRulesOf } from "../../form/storage/useRulesOf";
import { draftValues } from "../../form/useUnitSchema";
import { toast } from "../../ui/toasts";
import { LinkCell } from "./LinkCell";
import type { TabProps } from "./parts";
import { useStorageSize } from "./useStorageSize";
import { archiveEdits, common, modeEdits, MODES, recordOf, shownMode, type Record as Recording } from "./record";

const MIXED = "mixed";
const RECORD_PROPS = ["archiveId", "recordMode", "replicaFrom", "recordScheduleId"];

/** «Архив»: запись всех камер регистратора сразу. */
export function RecTab({ unit, parts: { cameras, storage } }: TabProps) {
  const t = useT();
  const id = useId();
  const { can, kinds, limits } = useSystem();
  const go = useNav((s) => s.go);
  const drafts = useDrafts((s) => s.drafts);
  const domainId = unit.domainId ?? null;
  const archives =
    useQuery({
      queryKey: ["archives", domainId],
      enabled: can("listUnits"),
      staleTime: 60_000,
      queryFn: () =>
        listUnits({ implements: "vms.archive/1", limit: limits.pageMax, ...(domainId !== null && { domainId }) }),
    }).data?.items ?? [];
  const all = [...cameras]
    .sort((a, b) => compareText(a.name, b.name))
    .map((camera) => ({ camera, rec: recordOf(camera, drafts[camera.uid]) }));
  const open = archives.filter((a) => {
    const spec = kinds.get(a.kind)?.["x-archive"];
    return takesNew(a) && (!spec || (spec.admits && spec.recordModes.some((m) => m !== "backup")));
  });
  // Куда может писать камера: хранилища её сервера, за ними сетевые
  const choicesOf = ({ properties }: Unit) => {
    const server = properties["serverId"] ?? unit.properties["serverId"];
    return server ? [...open.filter((a) => a.parentId === server), ...open.filter((a) => a.parentId === null)] : open;
  };
  const reach = cameras.map(choicesOf);
  const choices = open.filter((a) => reach.every((list) => list.includes(a)));
  const archiveName = (uid: string) => archives.find((a) => a.uid === uid)?.name ?? "…";
  const schedules =
    useQuery({ ...schedulesQuery, enabled: can("listSchedules"), staleTime: 60_000 }).data?.filter((s) => !s.owner) ??
    [];
  const schedule = common(all.map((x) => x.rec.scheduleId));
  const archive = common(all.map((x) => x.rec.archiveId));
  const mode = common(all.map((x) => shownMode(x.rec)));
  const set = (edits: (rec: Recording, camera: Unit) => object) => {
    for (const { camera, rec } of all) {
      const values: { readonly [name: string]: unknown } = { ...edits(rec, camera) };
      for (const [name, value] of Object.entries(values))
        if (isWritable(camera, name)) editUnit(camera, ["properties", name], value);
      // Прежнее хранилище ушло — «Архив тревог» на нём сервер не примет
      const props = draftValues(camera, drafts[camera.uid]);
      const alarm = alarmAfter(camera, props, rowsOf(props, camera), rowsOf({ ...props, ...values }, camera));
      if (alarm) editUnit(camera, ["properties", "alarmArchiveId"], alarm.value);
    }
  };
  const size = useStorageSize(storage) || "—";
  const { serverId } = unit.properties;
  const serverUid = typeof serverId === "string" ? serverId : "";
  const server = useNames(serverUid ? [serverUid] : []).get(serverUid);
  const rules = useRulesOf([unit])(unit.uid).filter((r) => r.action === "replicate").length;
  // В просмотре поля те же, но закрыты и без рамок
  const form = (editing: boolean) => {
    const locked = !editing;
    return (
      <div className={editing ? undefined : "cs-ro"}>
        {storage ? (
          <div className="nt">{t("ips.rec.edgeSize", { size })}</div>
        ) : (
          <p className="sub">{t("ips.rec.noEdge")}</p>
        )}
        <div className="g" style={{ marginBlockStart: 10 }}>
          <div>
            <label htmlFor={`${id}a`}>{t("ips.rec.archive")}</label>
            <select
              id={`${id}a`}
              disabled={locked}
              value={archive ?? MIXED}
              onChange={(e) => {
                const uid = e.target.value;
                set((rec) => archiveEdits(rec, uid));
                toast(t(uid ? "ips.rec.archiveSet" : "ips.rec.off", { n: cameras.length }));
              }}
            >
              {archive === null && (
                <option value={MIXED} disabled>
                  {t("ips.rec.mixed")}
                </option>
              )}
              <option value="">{t("ips.rec.noArchive")}</option>
              {archive && !choices.some((a) => a.uid === archive) && (
                <option value={archive}>{archiveName(archive)}</option>
              )}
              {choices.map((a) => (
                <option key={a.uid} value={a.uid}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}m`}>{t("ips.rec.mode")}</label>
            <select
              id={`${id}m`}
              disabled={locked}
              value={mode === "byRule" ? "none" : (mode ?? MIXED)}
              onChange={(e) => {
                set((rec, camera) =>
                  modeEdits(rec, e.target.value, choicesOf(camera)[0]?.uid, schedules[0]?.id, archive !== ""),
                );
                toast(t("ips.rec.modeSet", { n: cameras.length }));
              }}
            >
              {mode === null && (
                <option value={MIXED} disabled>
                  {t("ips.rec.mixed")}
                </option>
              )}
              {MODES.map((m) => (
                <option
                  key={m}
                  value={m}
                  disabled={mode !== m && ((m === "replica" && !storage) || (m === "sched" && !schedules.length))}
                >
                  {t(modeWord(m, archive !== ""))}
                </option>
              ))}
            </select>
          </div>
          {mode === "sched" && (
            <div>
              <label htmlFor={`${id}s`}>{t("rec.schedule")}</label>
              <select
                id={`${id}s`}
                disabled={locked}
                value={schedules.some((s) => s.id === schedule) ? (schedule ?? "") : ""}
                onChange={(e) => set(() => ({ recordScheduleId: e.target.value }))}
              >
                {!schedules.some((s) => s.id === schedule) && (
                  <option value="" disabled>
                    {t(schedule === null ? "ips.rec.mixed" : "rec.schedule.pick")}
                  </option>
                )}
                {schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {server && (
          <p className="sub">
            {t("ips.rec.onServer")} <b>{server}</b>: {t("ips.rec.choices")}
          </p>
        )}
        <p className="sub">{t("ips.rec.note")}</p>
      </div>
    );
  };
  const table = (
    <table>
      <thead>
        <tr>
          <th>{t("ips.col.camera")}</th>
          <th>{t("ips.rec.archive")}</th>
          <th>{t("ips.rec.mode")}</th>
        </tr>
      </thead>
      <tbody>
        {all.map(({ camera, rec }) => (
          <tr
            key={camera.uid}
            style={{ cursor: "pointer" }}
            onClick={() => go({ app: "hw", node: camera.uid, tab: "rec" }, { link: true })}
          >
            <LinkCell unit={camera} />
            <td>{rec.archiveId ? archiveName(rec.archiveId) : "—"}</td>
            <td>{isRecordMode(rec.mode) ? t(modeWord(rec.mode, rec.archiveId !== "")) : rec.mode}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const items: EditSection[] = [
    {
      id: "rec",
      title: t("ips.rec"),
      sum: String(cameras.length),
      mark: (
        <span className="sub" style={{ fontWeight: 400 }}>
          {cameras.length}
        </span>
      ),
      kids: cameras.flatMap((camera) => RECORD_PROPS.map((name) => ({ unit: camera, path: ["properties", name] }))),
      body: form,
    },
  ];
  if (storage)
    items.push({
      id: "edge",
      title: t("ips.edge"),
      body: <EdgeStorage edge={storage} onRecorder cameras={cameras.length} rules={rules} />,
    });
  items.push({ id: "cameras", title: t("ips.rec.cameras"), body: table });
  return <EditSections unit={unit} page="ipsrv.rec" items={items} />;
}
