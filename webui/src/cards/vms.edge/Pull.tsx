import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { inputMs, localInput } from "../../core/zone";
import { fetchUnitArchive } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { unitKey } from "../../core/units/queries";
import type { FrameSkip } from "../../form/storage/edge";
import type { EdgeDevice } from "../../form/storage/useEdgeDevices";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { useFramesText } from "./useReplication";

const HOUR = 3600_000;
/** Значение поля datetime-local. */
const lastHour = () => {
  const to = Math.floor(Date.now() / HOUR) * HOUR;
  return { from: localInput(to - HOUR), to: localInput(to) };
};

/** «Вручную»: забрать один период. */
export function Pull({ device, frameSkip }: { device: EdgeDevice; frameSkip: FrameSkip }) {
  const t = useT();
  const framesText = useFramesText();
  const client = useQueryClient();
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const fromId = useId();
  const toId = useId();
  const frames = frameSkip !== "none" && t("edge.frames.label", { what: framesText(frameSkip).toLowerCase() });

  const pull = async ({ from, to }: { from: string; to: string }) => {
    const targets = device.cameras.map((c) => ({ ...c, archiveId: c.properties["archiveId"] }));
    if (!targets.some((c) => c.archiveId)) {
      toast(t("edge.pull.noMain"));
      return;
    }
    // edgeOnly: забор пропусков не тратит квоту «закрепить»
    const asked = await Promise.allSettled(
      targets.map(({ uid, archiveId }) =>
        typeof archiveId === "string"
          ? fetchUnitArchive(uid, {
              archiveId,
              from: new Date(inputMs(from)).toISOString(),
              to: new Date(inputMs(to)).toISOString(),
              edgeOnly: true,
            })
          : Promise.reject(new Error("no archive")),
      ),
    );
    const ordered = asked.filter((r) => r.status === "fulfilled" && (r.value.edgeOrdered ?? 0) > 0).length;
    const refused = targets.filter((_, i) => asked[i]?.status === "rejected").map((c) => `«${c.name}»`);
    toast(
      [
        ordered ? t("edge.pull.done", { n: ordered }) : t("edge.pull.empty"),
        refused.length > 0 && t("edge.pull.refused", { names: refused.join(", ") }),
      ]
        .filter(Boolean)
        .join(" "),
    );
    void client.invalidateQueries({ queryKey: unitKey(device.edge.uid) });
  };

  return (
    <section className="card">
      <div className="ch">{t("edge.way.manual")}</div>
      <div className="cb">
        <p className="sub">
          {t("edge.manual.note")} {frames}
        </p>
        <Button small onClick={() => setPeriod(lastHour())}>
          {t("edge.pull")}
        </Button>
        {period && (
          <Confirm
            title={t("rec.pull")}
            action={t("rec.pull.do")}
            off={inputMs(period.to) > inputMs(period.from) ? undefined : t("rec.pull.order")}
            onConfirm={() => void pull(period)}
            onClose={() => setPeriod(null)}
          >
            <p>{t(`edge.pull.text.${device.onRecorder ? "recorder" : "card"}`)}</p>
            {frames && <p className="sub">{frames}</p>}
            <div className="er-pull">
              <label htmlFor={fromId}>{t("edge.pull.from")}</label>
              <input
                id={fromId}
                type="datetime-local"
                value={period.from}
                onChange={(e) => setPeriod({ ...period, from: e.target.value })}
              />
              <label htmlFor={toId}>{t("edge.pull.to")}</label>
              <input
                id={toId}
                type="datetime-local"
                value={period.to}
                onChange={(e) => setPeriod({ ...period, to: e.target.value })}
              />
            </div>
          </Confirm>
        )}
      </div>
    </section>
  );
}
