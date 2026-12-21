import { useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { ColorDot } from "../ColorField";
import { colorOfArchive } from "../colors";
import { channelOf, type CameraLine } from "../archiveCameras";
import { isRecordMode, modeName, rowsOf, type Row } from "../recording";
import { lineAt, liveRows, movesOf, onlyBackup, shownRows } from "../serverCameras";
import type { RecordingRule } from "../useRulesOf";
import { str } from "../volume";
import { DASH, NumberCell, Own } from "./cells";
import { HomeSelect } from "./HomeSelect";
import { RecordNote, Why } from "./RecordWhy";
import type { CameraTable } from "./useCameraTable";

interface Props {
  line: CameraLine;
  table: CameraTable;
  rules: readonly RecordingRule[];
  /** Срок хранилища */
  days: (archiveId: string) => number;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onOpen: () => void;
}
/** Камера и её записи: строка на каждое хранилище, у каждой свой режим и срок. */
export function HomeRows({ line, table, rules, days, checked, onCheck, onOpen }: Props) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const { unit } = line;
  const { name } = unit;
  const nameOf = (id: string) => table.archive(id)?.name ?? id;
  // Камера регистратора: адрес — его, у неё только номер канала
  const hub = str(unit.properties["ip"]) ? undefined : table.recorder(line);
  const address = hub
    ? [channelOf(unit) && t("acam.channel", { n: channelOf(unit) }), hub.name, hub.ip]
    : [str(unit.properties["ip"]), str(unit.properties["model"])];
  const rows: (Row | null)[] = shownRows(line.rows);
  const moves = movesOf(line);
  const more = table.canEdit(line) && rows.length > 0 && !adding && table.homesFor(line, null).length > 0;
  const list = rows.length ? rows : [null];
  const span = list.length + Number(adding);
  // Расписание и детектор у камеры одни на все записи: сказать о них один раз
  const noted = new Set<string>();
  return (
    <tbody className={checked ? "srv-cam ts-on" : "srv-cam"}>
      {list.map((row, i) => {
        const mode = row?.recordMode;
        // Расписание и детектор — общие, а правило у каждого хранилища своё
        const note = mode === undefined || mode === "none" || !noted.has(mode);
        if (mode) noted.add(mode);
        const last = i === list.length - 1;
        return (
          <tr
            key={i}
            className={["gtbl-r lan-r", checked && "ts-on", i > 0 && "srv-more"].filter(Boolean).join(" ")}
            data-unit={unit.uid}
            data-archive={row?.archiveId}
            onClick={onOpen}
          >
            {i === 0 && (
              <>
                <Own className="lan-chk" rows={span}>
                  <input
                    type="checkbox"
                    className="ts-chk"
                    aria-label={name}
                    checked={checked}
                    onChange={(e) => onCheck(e.target.checked)}
                  />
                </Own>
                <td rowSpan={span}>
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
                  {table.planned(line) && (
                    <span className="tag plan-tag" title={t("acam.plannedHint")}>
                      {t("stor.planned")}
                    </span>
                  )}
                </td>
              </>
            )}
            <Home line={line} row={row} table={table} nameOf={nameOf} moves={moves} last={last} />
            <Mode line={line} row={row} table={table}>
              {note && <RecordNote line={lineAt(line, row)} table={table} rules={rules} />}
              {!note && mode === "sched" && <Why>{t("scam.sameSchedule")}</Why>}
            </Mode>
            {row ? (
              <Own className="lan-edit-td">
                <NumberCell
                  label={t("scam.retIn", { name, storage: nameOf(row.archiveId) })}
                  value={row.retentionDays}
                  placeholder={days(row.archiveId)}
                  disabled={!table.canEdit(line) || row.readOnly}
                  onChange={(retentionDays) => table.change(lineAt(line, row), { retentionDays })}
                />
                <span className="lan-unit">{t("acam.days")}</span>
                {row.retentionDays === undefined && <span className="lan-sub2">{t("acam.asStorage")}</span>}
              </Own>
            ) : (
              <td>{DASH}</td>
            )}
            <td className="lan-numc srv-days">
              {row?.now.depthDays === undefined ? (
                DASH
              ) : (
                <span className="lan-num">
                  {row.now.depthDays < 1 ? t("acam.lessDay") : t("acam.dayCount", { n: Math.floor(row.now.depthDays) })}
                </span>
              )}
            </td>
            <Own className="lan-act srv-act">
              {last && more && (
                <Button
                  small
                  className="btn-icon"
                  title={t("scam.add")}
                  aria-label={t("scam.addOf", { name })}
                  onClick={() => setAdding(true)}
                >
                  <Icon name="plus" />
                </Button>
              )}
              {row && !row.readOnly && liveRows(line.rows).length > 1 && table.canEdit(line) && (
                <Button
                  small
                  className="btn-icon"
                  title={t("scam.dropHint")}
                  aria-label={t("scam.dropOf", { name, storage: nameOf(row.archiveId) })}
                  onClick={() => table.drop(line, row.archiveId)}
                >
                  <Icon name="x" />
                </Button>
              )}
            </Own>
          </tr>
        );
      })}
      {adding && (
        <tr className={checked ? "gtbl-r lan-r srv-more ts-on" : "gtbl-r lan-r srv-more"} data-unit={unit.uid}>
          <Own>
            <div className="srv-home">
              <span className="srv-dot" />
              <HomeSelect
                label={t("scam.addOf", { name })}
                className="lan-cell-in"
                value={null}
                hint={t("scam.pick")}
                off={null}
                homes={table.homesFor(line, null)}
                nameOf={nameOf}
                disabled={false}
                autoFocus
                onPick={(id) => {
                  if (id) table.add(line, id);
                  setAdding(false);
                }}
              />
            </div>
          </Own>
          <td>{DASH}</td>
          <td>{DASH}</td>
          <td className="lan-numc srv-days">{DASH}</td>
          <Own className="lan-act srv-act">
            <Button
              small
              className="btn-icon"
              title={t("scam.cancelAdd")}
              aria-label={t("scam.cancelAdd")}
              onClick={() => setAdding(false)}
            >
              <Icon name="x" />
            </Button>
          </Own>
        </tr>
      )}
    </tbody>
  );
}

interface CellProps {
  line: CameraLine;
  row: Row | null;
  table: CameraTable;
}
interface HomeProps extends CellProps {
  nameOf: (id: string) => string;
  moves: ReturnType<typeof movesOf>;
  /** Последняя запись камеры: под ней — хранилища, которые камера оставит */
  last: boolean;
}
function Home({ line, row, table, nameOf, moves, last }: HomeProps) {
  const t = useT();
  const { name } = line.unit;
  const id = row?.archiveId ?? "";
  const archive = table.archive(id);
  const homes = table.homesFor(line, row);
  const was = moves.was.get(id);
  const moved = was !== undefined;
  const wrote = liveRows(rowsOf(line.unit.properties, line.unit)).length > 0;
  const pend = moved || (!row && wrote);
  const single = liveRows(line.rows).length <= 1;
  return (
    <Own>
      <div className="lan-rec-cell">
        <div className="srv-home">
          <span className="srv-dot">
            <ColorDot color={archive ? colorOfArchive(archive) : null} />
          </span>
          <HomeSelect
            label={t("scam.homeOf", { name })}
            className={["lan-cell-in", pend && "pend", !row && !pend && "srv-off"].filter(Boolean).join(" ")}
            value={id}
            off={single && !row?.readOnly ? t("scam.off") : null}
            homes={homes}
            nameOf={nameOf}
            disabled={!table.canEdit(line) || row?.readOnly === true || (!homes.length && !row)}
            title={row?.readOnly ? t("scam.byServer") : undefined}
            onPick={(to) => {
              if (!row) {
                if (to) table.add(line, to);
              } else if (to) table.move(line, row.archiveId, to);
              else table.drop(line, row.archiveId);
            }}
          />
        </div>
        {moved && (
          <div className="lan-why lan-why-plan">
            {was !== null ? t("scam.was", { name: nameOf(was) }) : t(wrote ? "scam.wasNot" : "scam.wasOff")}
          </div>
        )}
        {last && onlyBackup(line) && <div className="lan-why">{t("rec.drop.backupOnly")}</div>}
        {last &&
          moves.gone.map((old) => (
            <div key={old} className="lan-why lan-why-plan">
              {t("scam.gone", { name: nameOf(old) })}{" "}
              <button type="button" className="lk" onClick={() => table.add(line, old)}>
                {t("scam.back")}
              </button>
            </div>
          ))}
      </div>
    </Own>
  );
}

function Mode({ line, row, table, children }: CellProps & { children: ReactNode }) {
  const t = useT();
  const modes = row ? table.rowModes(line, row) : [];
  const old = rowsOf(line.unit.properties, line.unit).find((r) => r.archiveId === row?.archiveId);
  return (
    <Own>
      <div className="lan-rec-cell">
        {row ? (
          <select
            className={old && old.recordMode !== row.recordMode ? "lan-cell-in srv-mode pend" : "lan-cell-in"}
            aria-label={t("scam.modeIn", {
              name: line.unit.name,
              storage: table.archive(row.archiveId)?.name ?? row.archiveId,
            })}
            value={row.recordMode}
            disabled={!table.canEdit(line) || row.readOnly}
            onChange={({ target: { value } }) => {
              if (isRecordMode(value)) table.change(lineAt(line, row), { recordMode: value });
            }}
          >
            {!modes.includes(row.recordMode) && <option value={row.recordMode}>{t(modeName(row.recordMode))}</option>}
            {modes.map((m) => (
              <option key={m} value={m}>
                {t(modeName(m))}
              </option>
            ))}
          </select>
        ) : (
          DASH
        )}
        {children}
      </div>
    </Own>
  );
}
