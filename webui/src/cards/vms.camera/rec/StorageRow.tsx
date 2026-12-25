import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Chips } from "../../../form/Chips";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Labelled } from "../../../ui/Labelled";
import { Menu } from "../../../ui/Menu";
import { serverLabels } from "../../../form/serverLabels";
import { useDuration } from "../useDuration";
import { changeRow, isRecordMode, modeChoices, modeName, replicaStream, sourcesOf, type Row } from "./recording";
import { ReplicaSource } from "./ReplicaSource";
import { useArchiveLabel } from "./useArchiveLabel";
import type { Recording } from "./useRecording";

interface Props {
  recording: Recording;
  row: Row;
  editing: boolean;
  onDrop: () => void;
}
interface PartProps {
  recording: Recording;
  row: Row;
  /** Свойство камеры, которое держит поле строки: сюда приводит отказ сервера (ui/reachField.ts) */
  field: (name: string) => string;
  /** Раздел правят. В просмотре поля те же, но закрыты и без рамок (cs-ro) */
  edit: boolean;
  /** Поле строки можно менять: у основной — своё свойство камеры, у других — extraArchives целиком */
  open: (name: string) => boolean;
  onChange: (change: Parameters<typeof changeRow>[2]) => void;
}

/** Строка хранилища. */
export function StorageRow({ recording, row, editing, onDrop }: Props) {
  const t = useT();
  const system = useSystem();
  const label = useArchiveLabel(recording);
  const name = label(row.archiveId);
  // Номер в extraArchives — среди тех строк, которые камера пишет сама
  const extra = `extraArchives.${recording.rows.filter((r) => !r.main && !r.readOnly).indexOf(row)}`;
  const part: PartProps = {
    recording,
    row,
    field: (key) => (row.main ? key : `${extra}.${key}`),
    edit: editing,
    open: (key) => editing && recording.open(row.main ? key : "extraArchives") && !recording.locked(row, key),
    onChange: (change) => recording.set(changeRow(recording.rows, row.archiveId, change, recording.context)),
  };
  if (row.readOnly)
    return (
      <tr>
        <td>
          {name}
          <div className="bk-hint">{t("rec.shared")}</div>
          <StateLine row={row} />
        </td>
        <td>{streamName(recording, row) ?? t("rec.mainStream")}</td>
        <td>
          {recording.spec(row.archiveId)?.serverWide && row.recordMode === "none"
            ? t("rec.mode.auto")
            : t(modeName(row.recordMode))}
        </td>
        <td />
      </tr>
    );
  // Убрали строку — меняется и основное хранилище, и список дополнительных
  const canDrop = editing && ["archiveId", "recordMode", "extraArchives"].every(recording.open);
  return (
    <tr>
      <td>
        <StorageSelect {...part} />
        <div className={row.main ? "bk-hint ca-main" : "bk-hint"}>
          {row.main && `${t("rec.main")} · `}
          <Retention recording={recording} row={row} />
        </div>
        {!row.main && recording.has(row, "labels") && (
          <Labels
            row={row}
            options={serverLabels(system)}
            edit={part.open("labels")}
            onChange={(labels) => part.onChange({ labels })}
          />
        )}
        {row.recordMode === "replica" && <ReplicaSource {...part} />}
        <Depth {...part} />
        <StateLine row={row} />
      </td>
      <td className="ca-fit" data-l={t("rec.col.stream")}>
        <StreamSelect {...part} />
      </td>
      <td className="ca-fit" data-l={t("rec.col.mode")}>
        <ModeSelect {...part} />
      </td>
      <td className="ca-x">
        <Menu
          button={
            <Button small className={canDrop ? "ca-more" : "ca-more cs-hide"} aria-label={t("rec.more", { name })}>
              <Icon name="ellipsis-vertical" />
            </Button>
          }
          items={[{ id: "drop", label: `${t("rec.drop")}…`, danger: true, onPick: onDrop }]}
        />
      </td>
    </tr>
  );
}

const streamName = ({ streams, context }: Recording, row: Row) =>
  streams.find((s) => s.id === (row.stream ?? context.mainStream))?.name;

function StorageSelect({ recording, row, field, open, onChange }: PartProps) {
  const t = useT();
  const label = useArchiveLabel(recording);
  const busy = recording.rows.map((r) => r.archiveId);
  // Порядок списка не меняется от выбора, как в старой
  const choices = recording.choices(row.main);
  const free = choices.filter((id) => id === row.archiveId || !busy.includes(id));
  const options = free.includes(row.archiveId) ? free : [row.archiveId, ...free];
  return (
    <select
      aria-label={t("rec.col.storage")}
      data-field={field("archiveId")}
      disabled={!open("archiveId")}
      value={row.archiveId}
      onChange={(e) => onChange({ archiveId: e.target.value })}
    >
      {options.map((id) => (
        <option key={id} value={id}>
          {label(id)}
        </option>
      ))}
    </select>
  );
}

function StreamSelect({ recording, row, field, open, onChange }: PartProps) {
  const t = useT();
  const { rows, context, streams } = recording;
  if (!streams.length) return t("rec.mainStream");
  return (
    <select
      aria-label={t("rec.col.stream")}
      data-field={field("stream")}
      title={streamName(recording, row)}
      disabled={!open("stream")}
      value={row.stream ?? context.mainStream}
      onChange={(e) => onChange({ stream: e.target.value })}
    >
      {streams
        .filter((s) => row.recordMode !== "replica" || s.id === replicaStream(rows, row, context))
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
    </select>
  );
}

function ModeSelect({ recording, row, field, open, onChange }: PartProps) {
  const t = useT();
  const { can } = useSystem();
  const { rows, context, noLicense, schedules } = recording;
  const modes = modeChoices(row, context);
  const off = {
    replica: !sourcesOf(rows, row, context).length || (noLicense && row.recordMode !== "replica"),
    sched: !schedules.length && !can("createSchedule"),
  };
  return (
    <select
      aria-label={t("rec.col.mode")}
      data-field={field("recordMode")}
      title={t(modeName(row.recordMode))}
      disabled={!open("recordMode")}
      value={row.recordMode}
      onChange={(e) => {
        if (isRecordMode(e.target.value)) onChange({ recordMode: e.target.value });
      }}
    >
      {[...modes, ...(modes.includes(row.recordMode) ? [] : [row.recordMode])].map((mode) => (
        <option key={mode} value={mode} disabled={(mode === "replica" || mode === "sched") && off[mode]}>
          {t(modeName(mode))}
        </option>
      ))}
    </select>
  );
}

interface LabelsProps {
  row: Row;
  options: { id: string; label: string }[];
  edit: boolean;
  onChange: (labels: string[]) => void;
}
function Labels({ row: { labels = [] }, options, edit, onChange }: LabelsProps) {
  const t = useT();
  if (edit) return <Chips label={t("cam.place.labels")} options={options} value={labels} onChange={onChange} />;
  // В просмотре кнопки меток видны, но не нажимаются
  return (
    <div inert>
      <Chips label={t("cam.place.labels")} options={options} value={labels} onChange={() => undefined} />
    </div>
  );
}

/** Срок хранения: свой или хранилища. */
function Retention({ recording, row }: { recording: Recording; row: Row }) {
  const t = useT();
  const days = row.retentionDays ?? recording.archive(row.archiveId)?.properties["retentionDays"];
  return typeof days === "number" && days > 0 ? t("cam.day", { n: days }) : t("rec.noLimit");
}

const DEFAULT_PRERECORD = 5;
function Depth({ recording, row, field, open, onChange }: PartProps) {
  const t = useT();
  const main = recording.rows.find((r) => r.main)?.preRecordSec ?? DEFAULT_PRERECORD;
  const days = recording.archive(row.archiveId)?.properties["retentionDays"];
  const fields = [
    { name: "retentionDays" as const, label: t("rec.retention"), empty: typeof days === "number" ? String(days) : "" },
    { name: "minDepthDays" as const, label: t("rec.minDepth"), empty: "" },
    // Репликация забирает готовую запись: предзаписи у неё нет
    ...(row.recordMode === "replica"
      ? []
      : [
          {
            name: "preRecordSec" as const,
            label: t("rec.preRecord"),
            empty: String(row.main ? DEFAULT_PRERECORD : main),
            hint: row.main ? undefined : t("rec.preRecord.hint", { n: main }),
          },
        ]),
  ].filter(({ name }) => recording.has(row, name));
  return (
    <div className="ca-depth">
      {fields.map(({ name, label, empty, ...more }) => (
        <Labelled key={name} label={label} field={field(name)}>
          {(id) => (
            <input
              id={id}
              type="number"
              min={0}
              disabled={!open(name)}
              placeholder={empty}
              title={"hint" in more ? more.hint : undefined}
              value={row[name] ?? ""}
              onChange={(e) =>
                onChange({ [name]: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0) })
              }
            />
          )}
        </Labelled>
      ))}
    </div>
  );
}

const STATES = ["running", "waiting", "stopped", "standby", "pending", "failed"] as const;
/** Что с записью сейчас. */
function StateLine({ row: { now, recordMode } }: { row: Row }) {
  const t = useT();
  const duration = useDuration();
  const known = STATES.find((s) => s === now.state);
  const parts = [
    now.state && t("rec.state", { state: known ? t(`rec.state.${known}`) : now.state }),
    now.replicaLagSec !== undefined && recordMode === "replica" && t("rec.lag", { time: duration(now.replicaLagSec) }),
    now.reason,
  ].filter(Boolean);
  return parts.length > 0 && <div className="bk-hint">{parts.join(" · ")}</div>;
}
