import { useId } from "react";
import { useT } from "../../../core/i18n/I18n";
import type { CameraLine } from "../archiveCameras";
import { isRecordMode, modeName } from "../recording";
import { leftScope, liveRows, sourceOf } from "../serverCameras";
import { HomeSelect } from "./HomeSelect";
import type { CameraTable } from "./useCameraTable";

interface Props {
  table: CameraTable;
  selected: readonly CameraLine[];
  /** Хранилище, к которому относятся действия: страница хранилища или выбранный фильтр */
  scope: string | null;
  /** Отмечено из того, чего нет в системе */
  found: number;
  total: number;
  onAll: () => void;
  onNone: () => void;
  onPut: () => void;
}
/** Отмеченные камеры: перенос, ещё одно хранилище и режим всем. Полоса стоит всегда — список под ней не сдвигается. */
export function HomePicked({ table, selected, scope, found, total, onAll, onNone, onPut }: Props) {
  const t = useT();
  const id = useId();
  const marked = selected.length + found;
  if (!marked) return <div className="lan-sel lan-sel-idle">{t("scam.idle")}</div>;
  const nameOf = (uid: string) => table.archive(uid)?.name ?? uid;
  const open = selected.filter((l) => table.canEdit(l) && !leftScope(l, scope));
  const items = open.map((line) => ({ line, row: sourceOf(line, scope), live: liveRows(line.rows) }));
  // Несколько хранилищ, и непонятно, какое из них переносить
  const unclear = items.some(({ row, live }) => !row && live.length > 0);
  const [head] = items;
  const homes = common(items.map(({ line, row }) => table.homesFor(line, row)));
  const home = head && !unclear && items.every((i) => i.row?.archiveId === head.row?.archiveId) ? head.row : undefined;
  const extra = common(items.map(({ line }) => table.homesFor(line, null)));
  const records = items.flatMap(({ line, row, live }) => (row ? [row] : live).map((r) => ({ line, row: r })));
  const modes = common(records.map(({ line, row }) => table.rowModes(line, row)));
  const mode = records.every((r) => r.row.recordMode === records[0]?.row.recordMode) ? records[0]?.row.recordMode : "";
  return (
    <div className="lan-sel">
      <span>
        <b>{t("acam.selected", { n: marked })}</b> {t("acam.selectedOf", { total })}
        {marked < total && (
          <>
            {" · "}
            <button type="button" className="lk lk-act" onClick={onAll}>
              {t("acam.selectAll", { n: total })}
            </button>
          </>
        )}
        {" · "}
        <button type="button" className="lk lk-act" onClick={onNone}>
          {t("acam.selectNone")}
        </button>
      </span>
      {selected.length > 0 && (
        <>
          <label className="lan-sel-l" htmlFor={`${id}h`}>
            {t("scam.home")}
          </label>
          <HomeSelect
            id={`${id}h`}
            className="lan-rec srv-pick"
            value={home === undefined ? null : (home?.archiveId ?? "")}
            off={t(items.some((i) => i.live.length > 1) ? "scam.drop" : "scam.off")}
            homes={homes}
            nameOf={nameOf}
            disabled={!open.length || unclear || (!homes.length && !home)}
            title={unclear ? t(scope === null ? "scam.unclear" : "scam.unclearHere") : undefined}
            onPick={(to) => {
              for (const { line, row } of items) {
                if (row && to) table.move(line, row.archiveId, to);
                else if (row) table.drop(line, row.archiveId);
                else if (to) table.add(line, to);
              }
            }}
          />
          <label className="lan-sel-l" htmlFor={`${id}m`}>
            {t("scam.mode")}
          </label>
          <select
            id={`${id}m`}
            className="lan-rec"
            value={mode ?? ""}
            disabled={!records.length}
            onChange={({ target: { value } }) => {
              if (!isRecordMode(value)) return;
              // Записей у камеры может быть несколько: режим всем — одной правкой
              for (const { line, row, live } of items) table.setModes(line, row ? [row] : live, value);
            }}
          >
            {!mode && (
              <option value="" disabled>
                {records.length ? t("acam.mixed") : "—"}
              </option>
            )}
            {mode && !modes.includes(mode) && <option value={mode}>{t(modeName(mode))}</option>}
            {modes.map((m) => (
              <option key={m} value={m}>
                {t(modeName(m))}
              </option>
            ))}
          </select>
          <HomeSelect
            label={t("scam.add")}
            className="lan-rec srv-pick"
            value={null}
            hint={t("scam.addMore")}
            off={null}
            homes={extra}
            nameOf={nameOf}
            disabled={!open.length || !extra.length}
            title={t("scam.add")}
            onPick={(to) => {
              if (to) for (const { line } of items) table.add(line, to);
            }}
          />
        </>
      )}
      {found > 0 && (
        <button type="button" className="btn s" onClick={onPut}>
          {t("acam.toPlan", { n: found })}
        </button>
      )}
    </div>
  );
}
/** Что есть в каждом списке. */
function common<T>([first = [], ...rest]: readonly T[][]): T[] {
  return first.filter((x) => rest.every((list) => list.includes(x)));
}
