import { useQueryClient } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import { useLanguage } from "../../core/i18n/language";
import { setWorkplace, useWorkplace } from "../../core/workplace";
import { toast } from "../../ui/toasts";
import { useNoteSetting } from "../../ui/useNoteSetting";
import { useSetLanguage } from "../../ui/useSetLanguage";
import { Control } from "./Controls";
import { OptionRow } from "./OptionRow";
import { DEVICES_KEY } from "./DeviceSelect";
import type { Setting } from "./settings";
import { useSettingText } from "./useSettingText";

/** Опция рабочего места: значение — только в этом браузере. */
export function PlaceRow({ setting, flash }: { setting: Setting; flash: boolean }) {
  const t = useT();
  const textOf = useSettingText();
  const language = useLanguage();
  const setLanguage = useSetLanguage();
  const saved = useWorkplace();
  const isLanguage = setting.control.type === "language";
  const value = isLanguage ? language : (saved[setting.id] ?? setting.initial);
  const changed = !isLanguage && value !== setting.initial;
  const note = useNoteSetting();
  const client = useQueryClient();
  const words = (x: unknown) => {
    const device =
      setting.control.type === "device" && x !== "default"
        ? client.getQueryData<MediaDeviceInfo[]>(DEVICES_KEY)?.find((d) => d.deviceId === x)
        : undefined;
    return device?.label ?? textOf(setting, x);
  };
  // false — значение прежнее: словарь языка не загрузился. О языке в журнал сообщает сам setLanguage
  const write = async (from: unknown, next: unknown) => {
    if (isLanguage) return setLanguage(String(next));
    setWorkplace(setting.id, next);
    note(t(setting.label), words(from), words(next));
    return true;
  };
  const set = async (next: unknown) => {
    if (next === value || !(await write(value, next))) return;
    toast(`${t(setting.label)}: ${textOf(setting, next)} — ${t("opt.thisBrowser")}`, {
      label: t("common.undo"),
      secs: 8,
      run: () => void write(next, value).then((done) => done && toast(t("opt.undone"))),
    });
  };
  return (
    <OptionRow setting={setting} changed={changed} flash={flash}>
      <Control setting={setting} value={value} readOnly={false} onChange={(next) => void set(next)} />
      {changed && (
        <button
          type="button"
          className="lk lk-act op-rst"
          onClick={() => {
            void set(setting.initial);
          }}
        >
          {t("opt.back", { x: textOf(setting, setting.initial) })}
        </button>
      )}
    </OptionRow>
  );
}
