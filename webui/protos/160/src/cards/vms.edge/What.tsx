import { useId } from "react";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { FRAME_SKIPS, type FrameSkip } from "../../form/storage/edge";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { useFramesText, type ReplicationEdits } from "./useReplication";
import { toast } from "../../ui/toasts";

interface Props {
  device: EdgeDevice;
  replication: ReplicationEdits;
  rules: number;
}
/** «Что забирать»: общее для всех способов. */
export function What({ device, replication, rules }: Props) {
  const t = useT();
  const framesText = useFramesText();
  const { all, archiveId } = replication.value;
  const noMain = device.cameras.filter((c) => !c.properties["archiveId"]).length;
  const where = [
    { way: t("edge.constant"), to: all && replication.archiveName(archiveId), none: t("edge.where.off") },
    { way: t("edge.way.rules"), to: rules > 0 && t("edge.where.rules"), none: t("edge.where.noRules") },
    { way: t("edge.way.manual"), to: t("edge.where.manual"), none: "" },
  ];
  return (
    <section className="card">
      <div className="ch">
        {t("edge.what")}
        <span className="sub" style={{ fontWeight: 400 }}>
          {framesText(replication.value.frameSkip)}
        </span>
      </div>
      <div className="cb">
        <div className="es-scope">
          <span>{t("edge.scope")}</span>
          {where.map(({ way }) => (
            <span key={way} className="es-chip">
              {way}
            </span>
          ))}
        </div>
        <p className="sub">{t(`edge.what.note.${device.onRecorder ? "recorder" : "card"}`)}</p>
        <Frames replication={replication} />
        <table className="er-tbl es-where">
          <colgroup>
            <col style={{ width: "38%" }} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th>{t("edge.way")}</th>
              <th>{t("edge.where")}</th>
            </tr>
          </thead>
          <tbody>
            {where.map(({ way, to, none }, i) => (
              <tr key={way}>
                <td>{way}</td>
                <td>
                  {to || <span className="sub">{none}</span>}
                  {i === 2 && noMain > 0 && <span className="sub"> {t("edge.where.noMain", { n: noMain })}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Checks device={device} />
      </div>
    </section>
  );
}

function Frames({ replication }: { replication: ReplicationEdits }) {
  const t = useT();
  const framesText = useFramesText();
  const id = useId();
  const { frameSkip } = replication.value;
  const about =
    frameSkip === "none" || frameSkip === "keyframes"
      ? t(`edge.frames.${frameSkip}.about`)
      : t("edge.frames.every.about", { n: frameSkip });
  return (
    <>
      <div className="es-row">
        <label htmlFor={id}>{t("edge.frames")}</label>
        <select
          id={id}
          value={frameSkip}
          disabled={!replication.editable}
          onChange={({ target: { value } }) => {
            const skip = FRAME_SKIPS.find((f) => f === value);
            if (!skip) return;
            replication.set({ frameSkip: skip });
            toast(t("edge.frames.toast", { what: framesText(skip).toLowerCase() }));
          }}
        >
          {FRAME_SKIPS.map((f) => (
            <option key={f} value={f}>
              {framesText(f)}
            </option>
          ))}
        </select>
      </div>
      <div className="es-viz">
        <span className="es-strip" aria-hidden="true">
          {Array.from({ length: CELLS }, (_, i) => (
            <i key={i} className={`es-${cellOf(frameSkip, i)}`} />
          ))}
        </span>
        <div className="es-scale">
          <span>{t("edge.scale.0")}</span>
          <span>{t("edge.scale.2")}</span>
          <span>{t("edge.scale.4")}</span>
        </div>
        <div className="er-legend">
          {(["a", "k", "s"] as const).map((c) => (
            <span key={c}>
              <i className={`es-${c}`} />
              {t(`edge.strip.${c}`)}
            </span>
          ))}
          <span className="sub">{t("edge.strip.unit")}</span>
        </div>
      </div>
      <div className="nt er-what">
        <b>{t("edge.frames.result")}</b> {about}
      </div>
    </>
  );
}

// Полоса за 4 минуты: деление — 2 секунды, в каждом один опорный кадр
const CELLS = 120;
function cellOf(skip: FrameSkip, i: number): "a" | "k" | "s" {
  if (skip === "none") return "a";
  return skip === "keyframes" || (i * 2) % Number(skip) === 0 ? "k" : "s";
}

/** Можно ли забирать: носитель и протокол. */
function Checks({ device: { edge, onRecorder } }: { device: EdgeDevice }) {
  const t = useT();
  const { link, observed } = edge.status ?? {};
  const media: MessageKey | null =
    link === "offline" ? "edge.check.noLink" : observed?.["mediaOk"] === false ? "edge.check.noMedia" : null;
  const rows: { text: MessageKey; why: MessageKey | null }[] = [
    { text: onRecorder ? "edge.check.disk" : "edge.check.card", why: media },
    { text: "edge.check.profileG", why: observed?.["profileG"] === false ? "edge.check.noProfileG" : null },
  ];
  return (
    <div className="er-checks">
      {rows.map(({ text, why }) => (
        <div key={text} className={why ? "er-ck bad" : "er-ck ok"}>
          <span className="er-mk" aria-hidden="true">
            {why ? "!" : "✓"}
          </span>
          <span>
            {t(text)}
            {why && <small>{t(why)}</small>}
          </span>
        </div>
      ))}
    </div>
  );
}
