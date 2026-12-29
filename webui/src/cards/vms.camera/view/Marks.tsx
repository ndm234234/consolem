import type { Bookmark, Unit } from "../../../core/api/gen/contract.schemas";
import { useOpenOrder } from "../../../form/export/useOpenOrder";
import { useReference } from "../../../form/export/useOrder";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { Player } from "../../../core/video/player";
import { Icon } from "../../../ui/Icon";
import { useTime } from "../../../form/frame/time";
import { NewMark } from "./NewMark";
import { useMarkOptions } from "./useMarkOptions";
import type { Timeline } from "./useTimeline";

const PAD_SEC = 30;

/** Закладки периода и новая закладка. */
export function Marks({ unit, player, timeline }: { unit: Unit; player: Player; timeline: Timeline }) {
  const t = useT();
  const time = useTime();
  const { can, feature } = useSystem();
  const { data, error } = timeline.marks;
  const openOrder = useOpenOrder();
  const { categories } = useMarkOptions(unit);
  const namesOf = ({ categories: ids = [] }: Bookmark) => categories.filter((c) => ids.includes(c.id));
  const pad = (useReference().data?.limits.bookmarkPadSec ?? PAD_SEC) * 1000;
  // Отрезок — его границы, момент — немного до и после
  const exportMark = (mark: Bookmark) => {
    const { id, occurred, type, to } = mark;
    const at = Date.parse(occurred);
    // Комментария нет — о чём закладка, говорят её категории
    const note =
      mark.note ||
      namesOf(mark)
        .map((c) => c.label)
        .join(", ");
    void openOrder({
      cameras: [{ uid: unit.uid }],
      periods: [type === "span" && to ? { from: at, to: Date.parse(to) } : { from: at - pad, to: at + pad }],
      bookmarkId: id,
      comment: note,
      origin: t("view.origin.mark", { note: note || t("marks.unnamed"), at: time.short(at) }),
    });
  };
  return (
    <>
      {data?.items.length ? (
        <ul className="tl-ev">
          {data.items.map((m) => {
            const at = Date.parse(m.occurred);
            const till = m.type === "span" && m.to ? `–${time.clock(Date.parse(m.to))}` : "";
            return (
              <li key={m.id}>
                <button type="button" className="lk tl-go" onClick={() => timeline.go(at)}>
                  <span className="sub">
                    {time.short(at)}
                    {till}
                  </span>{" "}
                  {m.note || (namesOf(m).length ? "" : t("marks.unnamed"))} <span className="sub">{m.by}</span>
                </button>{" "}
                {m.confidential && (
                  <span className="mk-lock" role="img" aria-label={t("marks.secret")} title={t("marks.secret")}>
                    <Icon name="lock" size={14} />
                  </span>
                )}{" "}
                {namesOf(m).map((c) => (
                  <span key={c.id} className="tag">
                    {c.label}
                  </span>
                ))}{" "}
                {can("createExport") && feature("exportVideo") && (
                  <button type="button" className="lk" onClick={() => exportMark(m)}>
                    {t("rail.export")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="sub">{t(error ? "view.marks.denied" : "view.marks.empty")}</p>
      )}
      {can("createUnitBookmark") && !error && <NewMark unit={unit} player={player} />}
    </>
  );
}
