import { useBlock } from "../../ui/useBlock";
import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { Switch } from "../../form/Field";
import { type FieldSchema } from "../../form/schema";
import { Icon } from "../../ui/Icon";
import { hasDeviceFields, useSendMode, type SendMode } from "./sendMode";
import { useSendSwitch } from "./useSendSwitch";

interface Props {
  unit: Unit;
  schema: FieldSchema;
  tab: string;
}

/** Строка над разделами вкладки, где есть настройки самой камеры: «Отправлять настройки устройству». */
export function ModeLine({ unit, schema, tab }: Props) {
  const t = useT();
  const mode = useSendMode(unit);
  if (mode.rtsp)
    return tab === "vid" ? (
      <div className="cs-mode">
        <Icon name="lock" />
        <span>{t("cam.mode.rtsp")}</span>
      </div>
    ) : null;
  if (tab !== "vid" && !hasDeviceFields(schema, `tab.camera.${tab}`)) return null;
  if (!mode.known) return null;
  if (mode.recorder) return <ByRecorder mode={mode} recorder={mode.recorder} />;
  return <OwnSwitch unit={unit} schema={schema} mode={mode} />;
}

function ByRecorder({ mode, recorder }: { mode: SendMode; recorder: Unit }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const note = mode.on ? "cam.mode.on" : mode.late ? "cam.mode.late" : "cam.mode.offRecorder";
  return (
    <div className={mode.on ? "cs-mode cs-mode-inh on" : "cs-mode cs-mode-inh"}>
      {!mode.on && <Icon name="lock" size={13} />}
      <span className="cs-mode-t">
        <b>{t("cam.send")}</b>: {t(mode.on || mode.late ? "cam.mode.recorderOn" : "cam.mode.recorderOff")}{" "}
        <button
          type="button"
          className="lk"
          onClick={() => go({ app: "hw", node: recorder.uid, tab: "gen" }, { link: true })}
        >
          {recorder.name}
        </button>
        . {t(note)} {t("cam.mode.recorder")}
      </span>
    </div>
  );
}

function OwnSwitch({ unit, schema, mode }: { unit: Unit; schema: FieldSchema; mode: SendMode }) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const { touch } = useBlock("send");
  const { toggle, question } = useSendSwitch(unit, schema, mode.on);
  return (
    <div className={mode.on ? "cs-mode cs-mode-sw on" : "cs-mode cs-mode-sw"} {...touch}>
      <span className="cs-send" title={t("cam.mode.hint")}>
        <Switch on={mode.on} labelId={id} disabled={!canEditField(system, unit, "streamsMode")} onChange={toggle} />
        <b id={id}>{t("cam.send")}</b>
      </span>
      <span className="cs-mode-t">
        {!mode.on && <Icon name="lock" size={13} />} {t(mode.on ? "cam.mode.on" : "cam.mode.off")}
      </span>
      {question}
    </div>
  );
}
