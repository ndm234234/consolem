import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { isOf } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { childrenQuery } from "../../../core/units/queries";
import { AlarmSelect } from "../AlarmSelect";
import { ALARM } from "../alarmArchive";
import { DECIMATIONS, channelOf, DEFAULT_PRE, preOf, type CameraLine } from "../archiveCameras";
import { ColorDot } from "../ColorField";
import { colorOfArchive } from "../colors";
import { keyOf } from "../../../ui/fieldFocus";
import { isRecordMode } from "../recording";
import { str } from "../volume";
import type { RecordingRule } from "../useRulesOf";
import { RecordWhy } from "./RecordWhy";
import type { CameraTable } from "./useCameraTable";

interface Props {
  line: CameraLine;
  table: CameraTable;
  /** Таблица сервера: у камер разные хранилища */
  onServer: boolean;
  rules: readonly RecordingRule[];
  /** Срок хранилища */
  days: number;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onOpen: () => void;
}
export function CameraRow({ line, table, onServer, rules, days, checked, onCheck, onOpen }: Props) {
  const t = useT();
  const { unit, row } = line;
  const name = unit.name;
  const editable = table.canEdit(line);
  const whyNot = table.whyNot(line);
  // Камера регистратора: адрес — его, у неё только номер канала
  const hub = onServer && str(unit.properties["ip"]) ? undefined : table.recorder(line);
  const address = hub
    ? [channelOf(unit) && t("acam.channel", { n: channelOf(unit) }), hub.name, hub.ip]
    : [str(unit.properties["ip"]), str(unit.properties["model"])];
  return (
    <tr
      className={["gtbl-r lan-r", hub && "lan-r-nvr", checked && "ts-on"].filter(Boolean).join(" ")}
      data-unit={unit.uid}
      onClick={onOpen}
    >
      <Own className="lan-chk">
        <input
          type="checkbox"
          className="ts-chk"
          aria-label={name}
          checked={checked}
          onChange={(e) => onCheck(e.target.checked)}
        />
      </Own>
      <td>
        <span
          className="lan-name"
          role="link"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") onOpen();
          }}
        >
          {name}
        </span>
        <span className="lan-sub">{address.filter(Boolean).join(" · ")}</span>
      </td>
      <Own>
        <div className="lan-rec-cell">
          <div className="lan-rec-line">
            <select
              className={["lan-rec", row && "on", table.planned(line) && "pend"].filter(Boolean).join(" ")}
              aria-label={t("acam.modeOf", { name })}
              value={row?.recordMode ?? "none"}
              disabled={!editable || whyNot !== null}
              title={whyNot ?? undefined}
              onChange={({ target: { value } }) => {
                if (isRecordMode(value)) table.setMode(line, value);
              }}
            >
              <option value="none">{t(table.bindingNow(line) === "other" ? "acam.offHere" : "acam.off")}</option>
              {table.modes(line).map((m) => (
                <option key={m} value={m}>
                  {t(`rec.mode.${m}`)}
                </option>
              ))}
            </select>
            {table.planned(line) && (
              <span className="tag plan-tag" title={t("acam.plannedHint")}>
                {t("stor.planned")}
              </span>
            )}
          </div>
          {whyNot !== null && <div className="lan-why">{whyNot}</div>}
          <RecordWhy line={line} table={table} onServer={onServer} rules={rules} />
        </div>
      </Own>
      {row ? (
        <Params line={line} row={row} table={table} days={days} />
      ) : (
        Array.from({ length: 5 }, (_, i) => <td key={i}>{DASH}</td>)
      )}
      {table.alarm && (
        <Own className="lan-edit-td">
          <AlarmCell line={line} table={table} />
        </Own>
      )}
      <td className="lan-act" />
    </tr>
  );
}
const DASH = <span className="lan-na">—</span>;

/** «Архив тревог» камеры: список её архивов в строке; камера не пишет никуда — прочерк. */
function AlarmCell({ line, table }: { line: CameraLine; table: CameraTable }) {
  const t = useT();
  const { unit } = line;
  const text = table.alarmText(line);
  if (text === null) return DASH;
  const value = line.props[ALARM];
  const id = typeof value === "string" && value !== "" ? value : null;
  const archive = id === null ? undefined : table.archive(id);
  return (
    <div className="alarm-cell" data-field={keyOf(unit.uid, ["properties", ALARM])}>
      <ColorDot color={archive ? colorOfArchive(archive) : null} />
      <AlarmSelect
        className="lan-cell-in"
        ariaLabel={t("acam.alarmOf", { name: unit.name })}
        rows={line.rows}
        value={value}
        label={(archiveId) => table.archive(archiveId)?.name ?? archiveId}
        disabled={!table.alarmOpen(line)}
        onChange={(archiveId) => table.setAlarm(line, archiveId)}
      />
    </div>
  );
}

/** Ячейка с полями: щелчок мимо поля камеру не открывает. */
function Own({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <td className={className} onClick={(e) => e.stopPropagation()}>
      {children}
    </td>
  );
}

type ParamsProps = Pick<Props, "line" | "table" | "days"> & { row: NonNullable<CameraLine["row"]> };
function Params({ line, row, table, days }: ParamsProps) {
  const t = useT();
  const { name } = line.unit;
  const off = !table.canEdit(line);
  const ownPre = line.rows.find((r) => r.main)?.preRecordSec ?? DEFAULT_PRE;
  return (
    <>
      <Own className="lan-edit-td">
        <StreamSelect line={line} row={row} table={table} />
      </Own>
      <Own className="lan-edit-td">
        {preOf(line) === null ? (
          DASH
        ) : (
          <>
            <NumberCell
              label={t("acam.preOf", { name })}
              value={row.preRecordSec}
              placeholder={row.main ? DEFAULT_PRE : ownPre}
              max={30}
              disabled={off}
              onChange={(preRecordSec) => table.change(line, { preRecordSec })}
            />
            <span className="lan-unit">{t("acam.sec")}</span>
          </>
        )}
      </Own>
      <Own className="lan-edit-td">
        <NumberCell
          label={t("acam.retentionOf", { name })}
          value={row.retentionDays}
          placeholder={days}
          disabled={off}
          onChange={(retentionDays) => table.change(line, { retentionDays })}
        />
        <span className="lan-unit">{t("acam.days")}</span>
        {row.retentionDays === undefined && <span className="lan-sub2">{t("acam.asStorage")}</span>}
      </Own>
      <Own className="lan-edit-td">
        <select
          className="lan-cell-in"
          aria-label={t("acam.decimationOf", { name })}
          value={str(row.decimation)}
          disabled={off}
          onChange={(e) => table.change(line, { decimation: e.target.value || undefined })}
        >
          {DECIMATIONS.map((d) => (
            <option key={d} value={d}>
              {d === "" || d === "keyframes"
                ? t(d ? "acam.keyframes" : "acam.allFrames")
                : t("acam.frameEvery", { n: parseInt(d, 10) })}
            </option>
          ))}
        </select>
      </Own>
      <td className="lan-numc">
        {row.now.depthDays === undefined ? (
          DASH
        ) : (
          <span className="lan-num">
            {row.now.depthDays < 1 ? t("acam.lessDay") : t("acam.dayCount", { n: Math.floor(row.now.depthDays) })}
          </span>
        )}
      </td>
    </>
  );
}

function StreamSelect({ line, row, table }: Omit<ParamsProps, "days">) {
  const t = useT();
  const system = useSystem();
  const children = useQuery(childrenQuery(line.unit.uid)).data ?? [];
  const streams = children
    .filter((c) => isOf(system, c.kind, "vms.stream/1"))
    .map((s) => ({ id: str(s.properties["streamId"]) || s.uid, name: s.name }))
    .toSorted((a, b) => Number(b.id === "main") - Number(a.id === "main"));
  const value = row.stream ?? streams[0]?.id ?? "main";
  return (
    <select
      className="lan-cell-in"
      title={streams.find((s) => s.id === value)?.name}
      aria-label={t("acam.streamOf", { name: line.unit.name })}
      value={value}
      disabled={!table.canEdit(line) || row.recordMode === "replica"}
      onChange={(e) => table.change(line, { stream: e.target.value })}
    >
      {!streams.some((s) => s.id === value) && <option value={value}>{children.length ? value : "…"}</option>}
      {streams.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

interface NumberProps {
  label: string;
  value: number | undefined;
  placeholder: number;
  max?: number;
  disabled: boolean;
  onChange: (value: number | undefined) => void;
}
function NumberCell({ label, value, placeholder, max, disabled, onChange }: NumberProps) {
  return (
    <input
      type="number"
      className="lan-cell-in lan-cell-num"
      min={0}
      max={max}
      step={1}
      aria-label={label}
      value={value ?? ""}
      placeholder={String(placeholder)}
      disabled={disabled}
      onChange={({ target: { value: text } }) =>
        onChange(text === "" ? undefined : Math.min(max ?? Infinity, Math.max(0, Math.round(Number(text)))))
      }
    />
  );
}
