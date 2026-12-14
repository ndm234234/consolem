import { useIntl } from "react-intl";
import type { Rule, Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { useNames } from "../../form/RefField";
import { gapsUnknown, replicationOf, statusOf, type Overview } from "../../form/storage/edge";
import { rulePlace } from "../../form/storage/rulePlace";
import { useSizeText } from "../../form/storage/size";
import { useDuration } from "../../form/storage/useDuration";
import { type EdgeDevice } from "../../form/storage/useEdgeDevices";
import { Icon } from "../../ui/Icon";

export interface EdgeLine {
  device: EdgeDevice;
  camera: Unit;
  rules: readonly Rule[];
  state: Overview;
  rep: "all" | "rules" | "off";
  server: string;
}
export const CLASSES: Record<Overview, string> = {
  lost: "lost",
  wait: "wait",
  run: "run",
  plan: "plan",
  ok: "ok",
  out: "off",
  off: "off",
};
export const unknownGaps = ({ device: { edge, onRecorder }, camera, rules }: EdgeLine) =>
  gapsUnknown(edge, camera.uid, onRecorder, rules.length);
/** Пояснение состояния: «Пропусков в архиве нет» — только когда история пропусков есть у всех этих камер. */
export const aboutKey = (state: Overview, lines: readonly EdgeLine[]) =>
  state === "ok" && lines.some(unknownGaps) ? "eov.about.ok.noGaps" : (`eov.about.${state}` as const);
export const isBad = (state: Overview) => state === "lost" || state === "wait";

export function Row({ line }: { line: EdgeLine }) {
  const { device, camera, rules, state, rep, server } = line;
  const t = useT();
  const sizeText = useSizeText();
  const go = useNav((s) => s.go);
  const { edge, owner, onRecorder } = device;
  const { archiveId } = replicationOf(edge.properties["replication"]);
  const to = useNames(archiveId === null ? [] : [archiveId]).get(archiveId ?? "") ?? "—";
  const size = edge.properties["sizeBytes"];
  return (
    <tr className={isBad(state) ? "eo-row bad" : "eo-row"}>
      <td>
        <button
          type="button"
          className="er-dev er-go"
          title={t("eov.open")}
          onClick={() => go({ app: "hw", node: edge.uid, tab: "rep" }, { link: true })}
        >
          <span className="ici ici-camera">
            <Icon name="cctv" />
          </span>
          <span className="er-nm">
            <b>{camera.name}</b>
            <small>
              {`${server} · ${
                onRecorder
                  ? t("eov.recorder", { name: owner.name })
                  : `${t("edge.card")}${size === undefined ? "" : ` ${sizeText(size)}`}`
              }`}
            </small>
          </span>
        </button>
      </td>
      <td className="eo-wr">
        {rep === "all" ? (
          <>
            {t("rec.edge.all")}
            <span className="eo-sub eo-rl">{t("eov.to", { name: to })}</span>
          </>
        ) : rep === "rules" ? (
          <>
            {t("rec.edge.byRules", { n: rules.length })}
            <span className="eo-sub eo-rl">
              {rules.map((rule) => (
                <button
                  key={rule.id}
                  type="button"
                  className="lk"
                  onClick={() => go(rulePlace(rule.id), { link: true })}
                >
                  {rule.name}
                </button>
              ))}
            </span>
          </>
        ) : (
          <span className="sub">{t("rec.edge.none")}</span>
        )}
      </td>
      <td>
        <span className={`er-st ${CLASSES[state]}`} title={t(aboutKey(state, [line]))}>
          {t(`eov.state.${state}`)}
        </span>
      </td>
      <td className="eo-wr">
        <Details device={device} camera={camera} state={state} rep={rep} />
      </td>
    </tr>
  );
}

function Details({ device, camera, state, rep }: Pick<EdgeLine, "device" | "camera" | "state" | "rep">) {
  const t = useT();
  const intl = useIntl();
  const duration = useDuration();
  const { edge, onRecorder } = device;
  const by = onRecorder ? "recorder" : "camera";
  const time = (at: string) =>
    intl.formatDate(at, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const range = (from: string, to: string) => {
    const oneDay = new Date(from).toDateString() === new Date(to).toDateString();
    return `${time(from)}–${oneDay ? intl.formatDate(to, { hour: "2-digit", minute: "2-digit" }) : time(to)}`;
  };
  const status = statusOf(edge, onRecorder ? camera.uid : undefined);
  const lost = status?.gaps?.find((g) => g.result === "lost");
  if (state === "lost" && lost)
    return (
      <>
        <span className="eo-bad">
          {t("eov.lost", {
            range: range(lost.from, lost.to),
            time: duration((Date.parse(lost.to) - Date.parse(lost.from)) / 1000),
          })}
        </span>{" "}
        <span className="eo-sub">{t(`eov.lost.${by}`)}</span>
      </>
    );
  if (state === "wait")
    return (
      <>
        <span className="eo-bad">{t(`eov.wait.${by}`)}</span> <span className="eo-sub">{t("eov.wait.later")}</span>
      </>
    );
  if (state === "out") return <span className="eo-sub">{t("eov.out")}</span>;
  if (state === "off" || !status) return <span className="eo-sub">{t("eov.off")}</span>;
  const next = status.nextTransferAt
    ? time(status.nextTransferAt)
    : rep === "off"
      ? "—"
      : t(rep === "all" ? "edge.status.always" : "edge.status.byRule");
  return (
    <>
      {t("eov.last", { time: status.lastTransferAt ? time(status.lastTransferAt) : "—" })}{" "}
      <span className="eo-sub">{t("eov.next", { time: next })}</span>
    </>
  );
}
