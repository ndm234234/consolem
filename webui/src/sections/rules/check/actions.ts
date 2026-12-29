import { PLACE } from "../keepCamera";
import { isFromMic } from "../stepTable";
import { isBlank, type Tools } from "./tools";

type Values = Readonly<Record<string, unknown>>;

/** Поля, которые заполняют вместе или только при своём выборе: таблица полей этого не говорит. */
export function fieldsProblem(
  key: string,
  p: Values,
  name: string,
  { t, words }: Pick<Tools, "t" | "words">,
  /** Объявила ли система поле: необъявленного нет в форме, и просить его нельзя */
  has: (id: string) => boolean,
): string {
  switch (key) {
    case "disable":
      // Поля нет — без срока, а пустое поле человек не дописал
      return p["minutes"] === "" || Number(p["minutes"] ?? 0) < 0 ? t("rules.bad.disable", { name }) : "";
    case "ptz.tour":
      return p["command"] !== "stop" && has("tour") && isBlank(p["tour"]) ? t("rules.bad.tour", { name }) : "";
    case "play":
      return isFromMic(p) && has("until") && (isBlank(p["until"]) || p["until"] === "file")
        ? t("rules.bad.micEnd", { name })
        : "";
    case "client.view": {
      // Без карты полей положения в форме нет
      const isSet = p["view"] === "map" && !isBlank(p["mapId"]) && PLACE.some((x) => !isBlank(p[x]));
      const map = typeof p["mapId"] === "string" ? words.units.get(p["mapId"]) : undefined;
      // У плана положения нет: о лишнем говорит само поле
      if (!isSet || map?.properties?.["mapType"] === "plan") return "";
      return ["lat", "lon"].some((x) => has(x) && isBlank(p[x])) ? t("rules.bad.place", { name }) : "";
    }
    default:
      return "";
  }
}
