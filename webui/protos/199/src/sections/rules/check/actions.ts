import { PLACE } from "../keepCamera";
import { isFromMic } from "../stepTable";
import { isBlank, type Tools } from "./tools";

type Values = Readonly<Record<string, unknown>>;

/** Поля, которые заполняют вместе или только при своём выборе: таблица полей этого не говорит. */
export function fieldsProblem(key: string, p: Values, name: string, { t, words }: Pick<Tools, "t" | "words">): string {
  switch (key) {
    case "disable":
      // Поля нет — без срока, а пустое поле человек не дописал
      return p["minutes"] === "" ? t("rules.bad.disable", { name }) : "";
    case "ptz.tour":
      return p["command"] !== "stop" && isBlank(p["tour"]) ? t("rules.bad.tour", { name }) : "";
    case "play":
      return isFromMic(p) && (isBlank(p["until"]) || p["until"] === "file") ? t("rules.bad.micEnd", { name }) : "";
    case "client.view": {
      const isSet = p["view"] === "map" && PLACE.some((x) => !isBlank(p[x]));
      const map = typeof p["mapId"] === "string" ? words.units.get(p["mapId"]) : undefined;
      // У плана положения нет: о лишнем говорит само поле
      if (!isSet || map?.properties?.["mapType"] === "plan") return "";
      return isBlank(p["lat"]) || isBlank(p["lon"]) ? t("rules.bad.place", { name }) : "";
    }
    default:
      return "";
  }
}
