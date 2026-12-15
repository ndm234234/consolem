import { useT } from "../../../core/i18n/I18n";
import type { Row } from "./useRows";

/** «Параметр — Было — Станет»; в окне сброса — с номером и «Сейчас» вместо «Было». */
export function RowsTable({ rows, now = false }: { rows: readonly Row[]; now?: boolean }) {
  const t = useT();
  return (
    <table className="bk-table">
      <thead>
        <tr>
          {now && <th>{t("bulk.col.number")}</th>}
          <th>{t("det.act.param")}</th>
          <th>{t(now ? "det.act.now" : "det.act.was")}</th>
          <th>{t("det.act.becomes")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, from, to }, i) => (
          <tr key={label}>
            {now && <td className="bk-num">{i + 1}</td>}
            <td>{label}</td>
            <td className="bk-note">{from}</td>
            <td>
              <b>{to}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
