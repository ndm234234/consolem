import { useQuery } from "@tanstack/react-query";
import { useT } from "../../core/i18n/I18n";
import type { Control } from "./settings";

interface Props {
  "aria-label": string;
  control: Extract<Control, { type: "device" }>;
  value: string;
  onChange: (id: string) => void;
}
export const DEVICES_KEY = ["opt", "devices"] as const;

/** Звуковые устройства этого компьютера. Их имена браузер открывает после разрешения на микрофон. */
export function DeviceSelect({ control, value, onChange, ...rest }: Props) {
  const t = useT();
  const { data = [] } = useQuery({
    queryKey: DEVICES_KEY,
    queryFn: () =>
      (navigator.mediaDevices as MediaDevices | undefined)?.enumerateDevices().catch(() => []) ?? Promise.resolve([]),
  });
  const devices = data.filter((d) => d.kind === control.kind && d.label && d.deviceId && d.deviceId !== "default");
  return (
    <select {...rest} value={value} onChange={(e) => onChange(e.target.value)}>
      {control.none && <option value="">{t(control.none)}</option>}
      <option value="default">{t("opt.device.default")}</option>
      {devices.map((d) => (
        <option key={d.deviceId} value={d.deviceId}>
          {d.label}
        </option>
      ))}
    </select>
  );
}
