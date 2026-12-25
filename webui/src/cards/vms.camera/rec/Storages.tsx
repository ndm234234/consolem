import { Fragment, useId, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { useNames } from "../../../form/RefField";
import { AlarmSelect } from "../../../form/storage/AlarmSelect";
import { hasAlarmField } from "../../../form/storage/alarmArchive";
import { ColorDot } from "../../../form/storage/ColorField";
import { colorOfArchive } from "../../../form/storage/colors";
import { isWritable } from "../../../core/kinds/abilities";
import type { FieldSchema } from "../../../form/schema";
import { asFields, refOf } from "../../../form/schema";
import { Confirm } from "../../../ui/Confirm";
import { Labelled } from "../../../ui/Labelled";
import { useSendMode } from "../sendMode";
import { RecordWhen } from "./RecordWhen";
import { addRow, dropRow, sourcesOf, type Row } from "./recording";
import { StorageRow } from "./StorageRow";
import { useArchiveLabel } from "./useArchiveLabel";
import type { Recording } from "./useRecording";
import type { RecordingRule } from "./useRecordingRules";

interface Props {
  recording: Recording;
  rules: RecordingRule[];
  editing: boolean;
}
/** «Хранилища и запись»: куда камера пишет, каким потоком и когда. */
export function Storages({ recording, rules, editing }: Props) {
  const t = useT();
  const label = useArchiveLabel(recording);
  const [asked, setAsked] = useState<Row | null>(null);
  const { rows, context, props } = recording;
  const main = rows.some((r) => r.main);
  // Первое хранилище — основное, следующие — в списке дополнительных
  const canAdd = main ? recording.open("extraArchives") : ["archiveId", "recordMode"].every(recording.open);
  const free = recording.choices(!main).filter((id) => !rows.some((r) => r.archiveId === id));
  return (
    <div className={editing ? undefined : "cs-ro"}>
      {rows.length > 0 ? (
        <>
          <div className="ca-wrap">
            <table className="ca-tbl">
              <thead>
                <tr>
                  <th>{t("rec.col.storage")}</th>
                  <th>{t("rec.col.stream")}</th>
                  <th>{t("rec.col.mode")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <Fragment key={row.archiveId}>
                    <StorageRow recording={recording} row={row} editing={editing} onDrop={() => setAsked(row)} />
                    {!row.readOnly && <RecordWhen recording={recording} rules={rules} row={row} editing={editing} />}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {recording.noLicense && rows.some((r) => !r.readOnly && sourcesOf(rows, r, context).length > 0) && (
            <NoLicense domainId={recording.unit.domainId} />
          )}
          {rows.some((r) => !r.readOnly) && <div className="bk-hint">{t("rec.retentionHint")}</div>}
        </>
      ) : (
        <div className="nt">{t("rec.none")}</div>
      )}
      <div className="ca-foot">
        {free.length ? (
          <select
            className={editing && canAdd ? "ca-add" : "ca-add cs-hide"}
            aria-label={t("rec.add")}
            value=""
            onChange={(e) => recording.set(addRow(rows, e.target.value, context))}
          >
            <option value="">＋ {t("rec.add")}…</option>
            {free.map((id) => (
              <option key={id} value={id}>
                {label(id)}
              </option>
            ))}
          </select>
        ) : (
          <span className="sub">{t(rows.length ? "rec.noMore" : "rec.noStorages")}</span>
        )}
      </div>
      <Alarm recording={recording} editing={editing} />
      <ServerNote server={props["serverId"]} />
      <div className="ca-set">
        <div className="ca-set-h">{t("rec.settings")}</div>
        <Microphone recording={recording} editing={editing} />
        <Notes recording={recording} />
      </div>
      {asked && <DropQuestion recording={recording} row={asked} onClose={() => setAsked(null)} />}
    </div>
  );
}

/** «Архив тревог»: куда сервер пишет видео тревоги, которую поднял оператор. */
function Alarm({ recording, editing }: PartProps) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const label = useArchiveLabel(recording);
  const { unit, rows, props, archive, setProp } = recording;
  if (!hasAlarmField(system, unit.kind) || !rows.some((r) => !r.readOnly)) return null;
  const value = typeof props["alarmArchiveId"] === "string" ? props["alarmArchiveId"] : "";
  const color = value === "" ? null : colorOfArchive(archive(value) ?? { properties: {} });
  const open = system.can("patchUnit") && isWritable(unit, "alarmArchiveId");
  return (
    <div className="g alarm">
      <div data-field="alarmArchiveId">
        <label id={`${id}l`} htmlFor={editing ? id : undefined}>
          {t("rec.alarm")}
        </label>
        {editing ? (
          <div className="alarm-in">
            <ColorDot color={color} />
            <AlarmSelect
              id={id}
              rows={rows}
              value={value}
              label={label}
              disabled={!open}
              onChange={(archiveId) => setProp("alarmArchiveId", archiveId)}
            />
          </div>
        ) : (
          <div role="group" aria-labelledby={`${id}l`} className="alarm-in alarm-ro">
            <ColorDot color={color} />
            {value === "" ? t("rec.alarm.main") : label(value)}
          </div>
        )}
        <div className="bk-hint">{t("rec.alarm.hint")}</div>
      </div>
    </div>
  );
}

function NoLicense({ domainId }: { domainId: string | null | undefined }) {
  const t = useT();
  const { apps } = useSystem();
  const go = useNav((s) => s.go);
  return (
    <div className="bk-hint">
      {t("rec.noLicense")}{" "}
      {apps.some((a) => a.id === "sys") && (
        <button
          type="button"
          className="lk lk-act"
          onClick={() => go({ app: "sys", option: "lic" }, { link: true, domain: domainId })}
        >
          {t("rec.openLicenses")}
        </button>
      )}
    </div>
  );
}

function ServerNote({ server }: { server: unknown }) {
  const t = useT();
  const uid = typeof server === "string" ? server : "";
  const name = useNames(uid ? [uid] : []).get(uid);
  return name ? (
    <p className="sub">
      {t("rec.onServer")} <b>{name}</b>
      {t("rec.onServer.choose")}
    </p>
  ) : null;
}

interface PartProps {
  recording: Recording;
  editing: boolean;
}
/** Микрофон, который пишется в архив: один из своих. */
function Microphone({ recording: { unit, props, children, open, setProp }, editing }: PartProps) {
  const t = useT();
  const { kinds } = useSystem();
  const field: FieldSchema = asFields(kinds.get(unit.kind)?.schema).properties?.["audioDeviceId"] ?? {};
  const mics = children.filter((c) => refOf(field)?.kinds?.includes(c.kind));
  if (!mics.length) return null;
  const { audioDeviceId } = props;
  const value = typeof audioDeviceId === "string" ? audioDeviceId : "";
  return (
    <div className="g">
      <Labelled label={t("rec.mic")}>
        {(id) => (
          <select
            id={id}
            value={value}
            disabled={!editing || !open("audioDeviceId")}
            onChange={(e) => setProp("audioDeviceId", e.target.value || undefined)}
          >
            <option value="">{t("rec.mic.first")}</option>
            {mics.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </Labelled>
    </div>
  );
}

function Notes({ recording: { rows, edge, unit, props } }: { recording: Recording }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { recorder } = useSendMode(unit);
  const replicas = rows.filter((r) => r.recordMode === "replica");
  const onRecorder = recorder && edge?.parentId === recorder.uid && replicas.some((r) => !r.replicaFrom);
  const recording = rows.some((r) => r.main);
  return (
    <>
      {!edge && <p className="sub">{t("rec.noEdge")}</p>}
      {replicas.length > 0 && (
        <div className="nt">
          {onRecorder && `${t("rec.onRecorder", { name: recorder.name })} `}
          {t("rec.replicaNote")}
          {replicas.some((r) => r.replicaOnDemand) && ` ${t("rec.onDemandNote")}`}
        </div>
      )}
      {rows.some((r) => r.recordMode === "backup") && <div className="nt">{t("rec.backupNote")}</div>}
      <p className="sub">{t(recording ? "rec.mainNote" : props["serverId"] ? "rec.offNote" : "rec.offNoServer")}</p>
      {recorder && (
        <p className="sub">
          {t("rec.inRecorder")}{" "}
          <button
            type="button"
            className="lk"
            onClick={() => go({ app: "hw", node: recorder.uid, tab: "rec" }, { link: true })}
          >
            {recorder.name}
          </button>{" "}
          {t("rec.inRecorder.all")}
        </p>
      )}
    </>
  );
}

function DropQuestion({ recording, row, onClose }: { recording: Recording; row: Row; onClose: () => void }) {
  const t = useT();
  const { rows, context, archiveName, unit } = recording;
  const left = dropRow(rows, row.archiveId, context);
  const main = left.find((r) => r.main);
  const shared = left.find((r) => r.readOnly);
  const after = main
    ? row.main
      ? t("rec.drop.newMain", { name: archiveName(main.archiveId) })
      : t("rec.drop.others")
    : shared
      ? t("rec.drop.shared", { name: archiveName(shared.archiveId) })
      : t(left.length ? "rec.drop.backupOnly" : "rec.drop.stops");
  return (
    <Confirm
      title={t("rec.drop")}
      action={t("rec.drop.do")}
      danger
      onConfirm={() => recording.set(left)}
      onClose={onClose}
    >
      <p>
        {t("rec.drop.text", { camera: unit.name, name: archiveName(row.archiveId) })} {after}
      </p>
      <p className="sub">{t("rec.drop.keep")}</p>
    </Confirm>
  );
}
