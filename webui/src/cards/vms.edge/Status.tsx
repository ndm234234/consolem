import { useT } from "../../core/i18n/I18n";
import { edgeState, statusOf } from "../../form/storage/edge";
import { EdgeChip } from "../../form/storage/EdgeChip";
import { useSizeText } from "../../form/storage/size";
import { useDuration } from "../../form/storage/useDuration";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { Tiles } from "../../ui/Tiles";
import { useTime } from "../../form/frame/time";

/** «Состояние репликации»: что сервер забрал, что осталось и чего уже нет. */
export function Status({ device: { edge }, all, rules }: { device: EdgeDevice; all: boolean; rules: number }) {
  const t = useT();
  const sizeText = useSizeText();
  const duration = useDuration();
  const status = statusOf(edge);
  const state = edgeState(status, rules);
  const clock = useTime();
  // Как в старой: «07.12, 18:27»; пропуск в пределах суток — «09.12, 22:02–22:30»
  const time = (at: string) => clock.short(Date.parse(at));
  const range = (from: string, to: string) => {
    const [a, b] = [Date.parse(from), Date.parse(to)];
    return `${clock.short(a)}–${clock.day(a) === clock.day(b) ? clock.time(b) : clock.short(b)}`;
  };
  const next = status?.nextTransferAt
    ? time(status.nextTransferAt)
    : all
      ? t("edge.status.always")
      : rules
        ? t("edge.status.byRule")
        : "—";
  return (
    <section className="card">
      <div className="ch">{t("edge.status")}</div>
      <div className="cb">
        {!status || !state ? (
          <p className="sub">{t("edge.status.none")}</p>
        ) : (
          <>
            <Tiles
              items={[
                { id: "now", label: t("rec.edge.now"), value: <EdgeChip state={state} /> },
                {
                  id: "left",
                  label: t("edge.status.left"),
                  value: typeof status.timeLeftSec === "number" ? duration(status.timeLeftSec) : "—",
                },
                { id: "today", label: t("edge.status.today"), value: sizeText(status.bytesToday ?? 0) },
                {
                  id: "last",
                  label: t("edge.status.last"),
                  value: status.lastTransferAt ? time(status.lastTransferAt) : "—",
                },
                { id: "next", label: t("edge.status.next"), value: next },
              ]}
            />
            {status.gaps?.length ? (
              <table className="er-gaps">
                <thead>
                  <tr>
                    <th>{t("edge.gap")}</th>
                    <th>{t("edge.gap.length")}</th>
                    <th>{t("edge.gap.result")}</th>
                  </tr>
                </thead>
                <tbody>
                  {status.gaps.map((g, i) => (
                    <tr key={i} className={g.result === "lost" ? "lost" : undefined}>
                      <td>{range(g.from, g.to)}</td>
                      <td>{duration((Date.parse(g.to) - Date.parse(g.from)) / 1000)}</td>
                      <td>{t(`edge.gap.${g.result}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : status.gaps ? (
              <p className="sub">{t("edge.gap.none")}</p>
            ) : null}
            <div className="er-act">
              <span className="sub">{t("edge.status.log")}</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
