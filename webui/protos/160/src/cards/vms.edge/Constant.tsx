import { useT } from "../../core/i18n/I18n";
import { Choice, Input } from "../../form/storage/inputs";
import { UnitLink } from "../../form/storage/UnitLink";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { edgeDays, useEdgeDays } from "../../form/storage/useEdgeVolume";
import { toast } from "../../ui/toasts";
import { DayLegend, DayStrip } from "./DayStrip";
import { useFramesText, type ReplicationEdits } from "./useReplication";

interface Props {
  device: EdgeDevice;
  replication: ReplicationEdits;
  rules: number;
}
const DAYS = { off: "LLLLLLLLLggLLLLLLLLLLLLL", all: "PPPPPPPPPPPPPPPPPPPPPPPP" } as const;

/** «Постоянная репликация»: выключена или забирать всё. */
export function Constant({ device, replication, rules }: Props) {
  const t = useT();
  const { value, editable, targets, set } = replication;
  const { all, archiveId, speedLimitMbps } = value;
  const save = (next: Parameters<typeof set>[0]) => {
    set(next);
    toast(t("edge.planned"));
  };
  const pick = (on: boolean) => {
    const to = archiveId ?? targets[0]?.uid ?? null;
    if (on && to === null) toast(t("edge.noTarget"));
    else {
      // Как в старой: сначала что выбрали, затем что это в плане
      toast(t("edge.constant.toast", { mode: t(on ? "rec.edge.all" : "rec.edge.none").toLowerCase() }));
      save({ all: on, ...(on && { archiveId: to }) });
    }
  };
  const options = targets.map((a) => ({ id: a.uid, label: a.name }));
  if (archiveId !== null && !targets.some((a) => a.uid === archiveId))
    options.push({ id: archiveId, label: replication.archiveName(archiveId) });
  return (
    <section className="card">
      <div className="ch">{t("edge.constant")}</div>
      <div className="cb">
        <div className="er-types" role="radiogroup" aria-label={t("edge.constant")}>
          {(["off", "all"] as const).map((type) => {
            const on = (type === "all") === all;
            return (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={on}
                className={on ? "er-t on" : "er-t"}
                disabled={!editable}
                onClick={() => pick(type === "all")}
              >
                <b>{t(type === "all" ? "rec.edge.all" : "rec.edge.none")}</b>
                <DayStrip hours={DAYS[type]} />
                <small>{t(`edge.${type}.${device.onRecorder ? "recorder" : "camera"}`)}</small>
                {type === "all" && (
                  <>
                    <small className="er-fit">{`${t("edge.fit")} ${t("edge.all.fit")}`}</small>
                    <small className="er-ax">{t("edge.all.axxon")}</small>
                  </>
                )}
              </button>
            );
          })}
        </div>
        <DayLegend />
        <fieldset className="es-dep" aria-label={t("edge.constant")} disabled={!all || !editable}>
          <div className="g er-g">
            <Choice
              label="edge.target"
              value={archiveId ?? ""}
              options={options}
              onChange={(id) => save({ archiveId: id })}
            />
          </div>
          {!all && <p className="bk-hint">{t("edge.off.note")}</p>}
          <details className="er-adv">
            <summary>{speedLimitMbps ? t("edge.speed.set", { n: speedLimitMbps }) : t("edge.speed.unset")}</summary>
            <div className="g">
              <Input
                label="edge.speed"
                type="number"
                value={speedLimitMbps}
                onChange={(v) => save({ speedLimitMbps: Math.min(1000, Math.max(0, Math.round(Number(v)))) })}
              />
              <div className="bk-hint er-wide">{t("edge.speed.hint")}</div>
            </div>
          </details>
        </fieldset>
        {device.onRecorder && <RecorderCameras device={device} replication={replication} />}
        <Result device={device} replication={replication} rules={rules} />
      </div>
    </section>
  );
}

function Result({ device, replication, rules }: Props) {
  const t = useT();
  const framesText = useFramesText();
  const daysText = useEdgeDays();
  const { all, archiveId, frameSkip } = replication.value;
  const place = device.onRecorder ? "recorder" : "card";
  const what = framesText(frameSkip).toLowerCase();
  const thin = frameSkip !== "none";
  const name = archiveId ? `«${replication.archiveName(archiveId)}»` : t("edge.result.target");
  const days = edgeDays(device);
  const text = [
    all
      ? t(`edge.result.${thin ? "thin" : "all"}.${place}`, { name, what })
      : t(`edge.result.${rules ? "rules" : "none"}.${place}`, { n: rules }),
    !all && rules > 0 && thin && t("edge.frames.label", { what }),
    (all || rules > 0) && days !== null && t("edge.result.keeps", { days: daysText(days) }),
  ];
  return (
    <div className="nt er-what">
      <b>{t("edge.result")}</b>
      {` ${text.filter(Boolean).join(" ")}`}
    </div>
  );
}

/** Одна настройка на все камеры регистратора; камеру можно исключить. */
function RecorderCameras({ device: { cameras }, replication }: Omit<Props, "rules">) {
  const t = useT();
  const { all, excluded } = replication.value;
  return (
    <div className={all ? "es-nvr" : "es-nvr es-off"}>
      <div className="es-h" role="heading" aria-level={4}>
        {t("edge.cams")}
      </div>
      <p className="sub">{t("edge.cams.note")}</p>
      <table className="er-cams">
        <thead>
          <tr>
            <th style={{ width: 40 }} />
            <th>{t("edge.gen.camera")}</th>
            <th>{t("edge.cams.live")}</th>
          </tr>
        </thead>
        <tbody>
          {cameras.map(({ uid, name, properties: { archiveId } }) => (
            <tr key={uid}>
              <td>
                <input
                  type="checkbox"
                  aria-label={name}
                  checked={!excluded.includes(uid)}
                  disabled={!all || !replication.editable}
                  onChange={(e) => {
                    replication.set({
                      excluded: e.target.checked ? excluded.filter((id) => id !== uid) : [...excluded, uid],
                    });
                    toast(t("edge.planned"));
                  }}
                />
              </td>
              <td>
                <UnitLink uid={uid} tab="rec" className="lk">
                  {name}
                </UnitLink>
              </td>
              <td>
                {typeof archiveId === "string" ? (
                  replication.archiveName(archiveId)
                ) : (
                  <span className="sub">{t("edge.cams.none")}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sub">
        {t("edge.cams.count", {
          n: cameras.filter((c) => !excluded.includes(c.uid)).length,
          total: cameras.length,
        })}
      </p>
    </div>
  );
}
