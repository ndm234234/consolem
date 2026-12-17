import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { isWritable } from "../../../core/kinds/abilities";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { newTour, readPresets, readTours, tourProblems, type Tour } from "./tours";
import { useTourText } from "./useTourText";

export const TOURS = ["properties", "tours"];
/** Туры камеры: черновик поверх сервера. */
export function useTours(unit: Unit): Tour[] {
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  return readTours(shown(unit, draft, TOURS));
}

/** Список туров. Правки идут в план. */
export function TourList({ unit, onOpen }: { unit: Unit; onOpen: (tour: Tour) => void }) {
  const t = useT();
  const text = useTourText();
  const { can } = useSystem();
  const tours = useTours(unit);
  const presets = readPresets(unit.properties["presets"]);
  const [removing, setRemoving] = useState<Tour | null>(null);
  const max = unit.properties["tourMax"];
  const readOnly = !can("patchUnit") || !isWritable(unit, "tours");
  const few = presets.length < 2;
  const full = typeof max === "number" && tours.length >= max;
  if (max === 0) return <p className="sub cv-pl-empty">{t("cam.tour.unsupported")}</p>;
  return (
    <>
      {tours.length ? (
        <ul className="cv-pl cv-trl">
          {tours.map((tour) => (
            <li key={tour.id} className="cv-tr" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
              <button
                type="button"
                className="cv-tr-name"
                title={t("cam.tour.edit")}
                disabled={readOnly}
                onClick={() => onOpen(tour)}
              >
                <b>{tour.name}</b>
                <small>
                  {text.row(tour)}
                  {tourProblems(tour, presets).length > 0 && (
                    <>
                      {" · "}
                      <span className="cv-bad">{t("cam.tour.bad")}</span>
                    </>
                  )}
                </small>
              </button>
              {!readOnly && (
                <Button
                  small
                  className="btn-icon"
                  aria-label={t("cam.tour.remove", { name: tour.name })}
                  onClick={() => setRemoving(tour)}
                >
                  <Icon name="trash" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub cv-pl-empty">{t(few ? "cam.tour.needPresets" : "cam.tour.empty")}</p>
      )}
      {!readOnly && (
        <div className="cv-pre-add">
          <Button
            small
            primary
            disabled={few || full}
            title={full ? t("cam.tour.max", { n: max }) : few ? t("cam.tour.needTwo") : t("cam.tour.addHint")}
            onClick={() => onOpen(newTour(t("cam.tour.newName", { n: tours.length + 1 }), presets, Date.now()))}
          >
            <Icon name="plus" />
            {t("cam.tour.add")}
          </Button>
        </div>
      )}
      {removing && (
        <Confirm
          danger
          count={1}
          title={t("cam.tour.removeAsk")}
          action={t("cam.ptz.removeGo")}
          onConfirm={() =>
            editUnit(
              unit,
              TOURS,
              tours.filter((x) => x.id !== removing.id),
            )
          }
          onClose={() => setRemoving(null)}
        >
          <ul className="bk-del">
            <li>{t("cam.tour.remove1", { name: removing.name })}</li>
            {removing.idleStartSec !== undefined && <li>{t("cam.tour.removeIdle")}</li>}
            <li>{t("cam.tour.remove2")}</li>
            <li>{t("cam.tour.remove3")}</li>
          </ul>
        </Confirm>
      )}
    </>
  );
}
