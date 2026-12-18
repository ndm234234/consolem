import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { ProfileCard } from "../../core/kinds/card";
import type { MessageKey } from "../../core/i18n/languages";
import { useNames } from "../../form/RefField";
import { useUnitSchema } from "../../form/useUnitSchema";
import { asOverlays } from "./area";
import { planText, withLabels } from "./labels";
import { asWords } from "./receiptText";
import { lazyPart } from "../../ui/lazyPart";

// Сервер принимает эти поля только при своём протоколе
const RS232 = ["comPort", "baudRate", "parity"];

const ConnTab = lazyPart(async () => (await import("./ConnTab")).ConnTab);
const TitlesTab = lazyPart(async () => (await import("./TitlesTab")).TitlesTab);

/** Касса: откуда идут строки и как оператор видит их титрами. */
function PosCard({ unit, tab }: { unit: Unit; tab: string }) {
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  const Tab = tab === "overlay" ? TitlesTab : ConnTab;
  return <Tab key={unit.uid} unit={unit} schema={withLabels(schema)} />;
}

function PlanOverlays({ value }: { value: unknown }) {
  const t = useT();
  const list = asOverlays(value);
  const names = useNames(list.map((o) => o.cameraId));
  const percent = (v: number) => Math.round(v * 100);
  if (!list.length) return "—";
  return list
    .map(({ cameraId, area: { x, y, w, h } }) => {
      const name = names.get(cameraId) ?? cameraId;
      return t("pos.planArea", { name, x: percent(x), y: percent(y), w: percent(w), h: percent(h) });
    })
    .join("; ");
}
function PlanWords({ value }: { value: unknown }) {
  const t = useT();
  return (
    asWords(value)
      .map((w) =>
        [
          `${w.msg} ${w.color ?? ""}/${w.bgEnabled === false ? t("pos.plan.noBg") : (w.bg ?? "")}`,
          w.caseSensitive && t("pos.plan.case"),
          w.wholeLine && t("pos.plan.line"),
        ]
          .filter(Boolean)
          .join(", "),
      )
      .join("; ") || "—"
  );
}

// Протокол и его поля сервер принимает одной правкой: в плане — одна строка «Приём данных», как в старой
const RECEIVE = ["protocol", "comPort", "baudRate", "parity", "udpMaxPacket"];
const receiveLines: NonNullable<ProfileCard["planLines"]> = (unit, rows, t) => {
  const own = rows.filter(
    (r) => r.path[0] === "properties" && r.path.length === 2 && RECEIVE.includes(r.path[1] ?? ""),
  );
  if (own.length < 2) return new Map();
  const at = (side: "from" | "to"): Record<string, unknown> => ({
    ...unit.properties,
    ...Object.fromEntries(own.map((r) => [r.path[1] ?? "", r[side]])),
  });
  const words = (o: Record<string, unknown>) => {
    const protocol = typeof o["protocol"] === "string" ? o["protocol"] : "tcp";
    const more = { rs232: [o["comPort"], o["baudRate"]], udp: [o["udpMaxPacket"]] }[protocol] ?? [];
    return [
      t(`pos.v.protocol.${protocol}` as MessageKey),
      ...more.filter((v) => v !== undefined && v !== null && v !== ""),
    ]
      .map(String)
      .join(", ");
  };
  const line = { label: t("pos.receive"), from: words(at("from")), to: words(at("to")) };
  const first = own.find((r) => r.path[1] === "protocol") ?? own[0];
  return new Map(own.map((r) => [r.path[1] ?? "", r === first ? [line] : []]));
};

export const posCard: ProfileCard = {
  for: "vms.pos/1",
  tabs: () => [
    { id: "gen", label: "pos.tab.gen" },
    { id: "overlay", label: "pos.tab.overlay" },
  ],
  Card: PosCard,
  planValues: { overlays: PlanOverlays, words: PlanWords },
  planWords: {
    overlayFontHeight: (v) => (typeof v === "number" ? `${Math.round(v * 100)} %` : "—"),
    // Начертание словами, строчными, как в старой: «жирный, курсив»; пусто — «обычное»
    overlayFontStyle: (v, t) =>
      Array.isArray(v) && v.length
        ? v.map((s) => t(`pos.v.overlayFontStyle.${String(s)}` as MessageKey).toLowerCase()).join(", ")
        : t("pos.plan.plain"),
  },
  planNames: {
    ip: "pos.address",
    overlays: "pos.plan.overlays",
    overlayFont: "pos.plan.font",
    overlayFontSize: "pos.plan.fontSize",
    overlayFontHeight: "pos.plan.fontHeight",
    overlayFontStyle: "pos.plan.fontStyle",
    overlayColor: "pos.plan.color",
    overlayBg: "pos.plan.bg",
    overlayBgTransparency: "pos.plan.bgClear",
  },
  planText: ([, name = ""], kind) => planText(name, kind?.schema),
  fieldOff: (unit, name) => {
    const protocol = unit.properties["protocol"] ?? "tcp";
    if (RS232.includes(name) && protocol !== "rs232") return "pos.off.rs232";
    return name === "udpMaxPacket" && protocol !== "udp" ? "pos.off.udp" : null;
  },
  planLines: receiveLines,
};
