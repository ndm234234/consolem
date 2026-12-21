import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { hasAbility, isFoldered } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNames } from "../../form/RefField";
import { SERVICES } from "../handKinds";
import { useAllFolders } from "../useAllFolders";
import { asFields } from "../../form/schema";
import { useValueText } from "../../form/useValueText";

/** Что копируют вместе. */
export interface Group {
  id: string;
  label: string;
  /** Значение источника словами */
  value: string;
  /** Копировать нечего */
  empty: boolean;
  values: Readonly<Record<string, unknown>>;
  folders?: readonly string[];
}

// Поля, которые копируют вместе; прочие виды копируют только общее
const FIELDS: Readonly<Record<string, readonly { label: MessageKey; fields: readonly string[] }[]>> = {
  email: [
    { label: "copyUnit.smtp", fields: ["mode", "smtp", "port", "ssl"] },
    { label: "copyUnit.recipients", fields: ["from", "to"] },
  ],
  sms: [{ label: "copyUnit.gateway", fields: ["gateway"] }],
  export: [{ label: "copyUnit.export", fields: ["path", "format"] }],
  relay: [{ label: "copyUnit.relay", fields: ["norm"] }],
  sensor: [{ label: "copyUnit.sensor", fields: ["norm", "alarmResetSec"] }],
};
const WITH_LOGIN = new Set(["ipsrv", "acfa", "eventsrc"]);

export function useGroups(unit: Unit, root: boolean): Group[] {
  const { kind, properties, folders = [] } = unit;
  const t = useT();
  const system = useSystem();
  const valueText = useValueText();
  const schema = asFields(system.kinds.get(kind)?.schema).properties ?? {};
  const names = useNames(folders);
  // Папка — полным путём, как в старой: «Офис на Тверской / Главное здание / Входная группа»
  const { all: paths } = useAllFolders();
  const folderName = (uid: string) => paths?.find((f) => f.uid === uid)?.name ?? names.get(uid) ?? uid;
  // Слова старой консоли: пустой SMTP-сервер и SSL
  const word = (f: string, value: unknown) =>
    f === "smtp" && value === ""
      ? t("copyUnit.noSmtp")
      : f === "ssl"
        ? t(value ? "copyUnit.ssl" : "copyUnit.noSsl")
        : null;
  const own = (FIELDS[kind] ?? []).map(({ label, fields }): Group => {
    const known = fields.flatMap((f) => {
      const field = schema[f];
      const value = properties[f] ?? field?.default;
      return field && value !== undefined ? [{ f, field, value }] : [];
    });
    return {
      id: label,
      label: t(label),
      value: known.map(({ f, field, value }) => word(f, value) ?? valueText(field, value)).join(" · ") || "—",
      empty: !known.length,
      values: Object.fromEntries(known.map(({ f, value }) => [f, value])),
    };
  });
  const enabled = properties["enabled"] !== false;
  const { login } = properties;
  return [
    ...own,
    ...(hasAbility(system, kind, "enable") || schema["enabled"]
      ? [
          {
            id: "enabled",
            label: t("copy.group.enabled"),
            value: t(enabled ? "common.on" : "common.off"),
            empty: false,
            values: { enabled },
          },
        ]
      : []),
    ...(root && !SERVICES.has(kind) && isFoldered(system, unit)
      ? [
          {
            id: "folders",
            label: t("copy.group.folders"),
            value: folders.map(folderName).join(", ") || t("copy.noFolders"),
            empty: !folders.length,
            values: {},
            folders,
          },
        ]
      : []),
    ...(WITH_LOGIN.has(kind)
      ? [
          {
            id: "login",
            label: t("copy.group.login"),
            value: t("copy.loginText"),
            empty: typeof login !== "string" || !login,
            values: { login },
          },
        ]
      : []),
  ];
}
