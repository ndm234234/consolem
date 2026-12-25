import { useBlock } from "../../ui/useBlock";
import { useId, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown, valueAt } from "../../core/draft/draft";
import { drafts, editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasSendMode, SEND_PATH, streamDeviceEdits } from "../../form/deviceEdits";
import { Switch } from "../../form/Field";
import { asFields } from "../../form/schema";
import { Confirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";

/** «Отправлять настройки устройству» — регистратору и всем его камерам. */
export function ModeLine({ unit, cameras }: { unit: Unit; cameras: readonly Unit[] }) {
  const t = useT();
  const id = useId();
  const { touch } = useBlock("send");
  const system = useSystem();
  const { kinds } = system;
  const [asked, setAsked] = useState(false);
  const on = useDrafts((s) => shown(unit, s.drafts[unit.uid], SEND_PATH) === "console");
  const { vendor } = unit.properties;
  const n = cameras.length;
  if (!n) return null;
  if (typeof vendor === "string" && /^rtsp$/i.test(vendor.trim()))
    return (
      <div className="cs-mode">
        <Icon name="lock" size={14} />
        <span>{t("ips.mode.rtsp")}</span>
      </div>
    );
  if (!hasSendMode(kinds, unit.kind)) return null;
  // Поля устройства у камер и потоков станут только для чтения: их правки получили бы отказ
  const turnOff = () => {
    const uids = new Set(cameras.map((c) => c.uid));
    for (const draft of Object.values(drafts.getState().drafts)) {
      const { base } = draft;
      if (!uids.has(base.uid) && !uids.has(base.parentId ?? "")) continue;
      const device = streamDeviceEdits(asFields(kinds.get(base.kind)?.schema), draft);
      for (const { path } of device) editUnit(base, path, valueAt(base, path));
    }
    editUnit(unit, SEND_PATH, unit.properties["streamsMode"] === undefined ? undefined : "device");
  };
  return (
    <div className={on ? "cs-mode cs-mode-sw on" : "cs-mode cs-mode-sw"} {...touch}>
      <span className="cs-send" title={t("ips.mode.hint")}>
        <Switch
          on={on}
          labelId={id}
          disabled={!canEditField(system, unit, "streamsMode")}
          onChange={() => {
            if (on) turnOff();
            else setAsked(true);
          }}
        />
        <b id={id}>{t("cam.send")}</b>
      </span>
      <span className="cs-mode-t">
        {!on && <Icon name="lock" size={13} />} {t(on ? "ips.mode.on" : "ips.mode.off", { n })} {t("ips.mode.cameras")}
      </span>
      {asked && (
        <Confirm
          title={t("cam.mode.askOn")}
          action={t("cam.mode.turnOn")}
          onClose={() => setAsked(false)}
          onConfirm={() => editUnit(unit, SEND_PATH, "console")}
        >
          <ul className="bk-del">
            <li>{t("ips.mode.willWrite", { name: unit.name, n })}</li>
            <li>{t("ips.mode.willReplace")}</li>
            <li>{t("ips.mode.mayRestart")}</li>
          </ul>
        </Confirm>
      )}
    </div>
  );
}
