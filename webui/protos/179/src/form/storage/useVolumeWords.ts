import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useArchiveWords } from "./archive";
import { useSizeText } from "./size";
import { str, volumeName, type VolumePlace, type VolumeProps } from "./volume";

const STATES = ["ready", "format", "open", "off", "maint", "broken", "unfmt", "error"] as const;
type State = (typeof STATES)[number];
const isState = (s: unknown): s is State => STATES.some((x) => x === s);

/** Том зашифрован, а ключа у сервера нет: записи не читаются. */
export const needsKey = ({ status }: Pick<Unit, "status">) => status?.observed?.["keyRequired"] === true;

/** Том словами: где лежит, сколько занимает, что с ним. */
export function useVolumeWords() {
  const t = useT();
  const intl = useIntl();
  const sizeText = useSizeText();
  const { provider } = useArchiveWords();
  const day = (at: unknown) => intl.formatDate(str(at), { dateStyle: "short" });
  const records = (p: VolumeProps) =>
    p["recordsFrom"]
      ? t("vol.records", { from: day(p["recordsFrom"]), to: day(p["recordsTo"] ?? p["recordsFrom"]) })
      : null;
  const where = (place: Pick<VolumePlace, "address" | "provider">, p: VolumeProps) => {
    const size = sizeText(p["sizeBytes"]);
    const disk = str(p["disk"]);
    if (place.address === "bucket")
      return [provider(place.provider), str(p["region"]), size].filter(Boolean).join(" · ");
    if (place.address === "nas") return `${t("vol.file", { size })} · ${str(p["login"]) || t("vol.noLogin")}`;
    if (p["mode"] === "file") return t("vol.file", { size });
    return p["mode"] === "dir" ? t("vol.dir", { disk, size }) : t("vol.part", { disk, size });
  };
  return {
    records,
    name: volumeName,
    about: (place: Pick<VolumePlace, "address" | "provider">, p: VolumeProps) =>
      p["encrypted"] === true ? `${where(place, p)} · ${t("vol.encrypted")}` : where(place, p),
    state: ({ properties, status }: Unit) => {
      const { state } = properties;
      const used = status?.observed?.["usedPercent"];
      if (status?.observed?.["keyRequired"] === true) return t("vol.state.key");
      if (isState(state) && state !== "ready") return t(`vol.state.${state}`);
      const ready = typeof used === "number" ? t("vol.used", { n: used }) : t("vol.state.ready");
      return [ready, records(properties)].filter(Boolean).join(" · ");
    },
  };
}
