import { useQuery } from "@tanstack/react-query";
import { FormattedMessage } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitQuery } from "../../core/units/queries";
import { asFields } from "../schema";
import { Button } from "../../ui/Button";
import { isShut, SIZED, type Settings } from "./family";
import { ClassChips, Help, Section, SizeRows, SwitchRow } from "./rows";
import { isWhole, sizeOf } from "./size";

export type Props = { settings: Settings };

export function ClassSection({ settings: { family, values, has, set, open } }: Props) {
  const t = useT();
  if ((family !== "linecross" && family !== "neural") || !has("classes")) return null;
  return (
    <Section title={t("det.classes")}>
      <ClassChips value={values["classes"]} disabled={!open("classes")} onChange={(v) => set("classes", v)} />
      <Help>{t("det.classes.help")}</Help>
    </Section>
  );
}

interface SizeProps extends Props {
  /** Рамки видны на кадре; нет — кадра нет */
  shown?: boolean;
  onShow?: (shown: boolean) => void;
}
export const hasSize = ({ family, has }: Settings) => SIZED.includes(family) && has("objectSize");
export function SizeSection({ settings, shown = false, onShow }: SizeProps) {
  const t = useT();
  const { values, set, open } = settings;
  if (!hasSize(settings)) return null;
  return (
    <Section
      title={t("det.size")}
      after={
        onShow && (
          <Button
            small
            className={shown ? "dw-sec-b on" : "dw-sec-b"}
            aria-pressed={shown}
            onClick={() => onShow(!shown)}
          >
            {t(shown ? "det.size.hide" : "det.size.show")}
          </Button>
        )
      }
    >
      <div className="dw-f">
        <SizeRows
          size={sizeOf(values["objectSize"])}
          disabled={!open("objectSize")}
          onChange={(size) => set("objectSize", isWhole(size) ? undefined : size)}
        />
        <Help>{t(shown ? "det.size.drag" : "det.size.help")}</Help>
      </div>
    </Section>
  );
}

/** Архив и показ: что сервер записывает и что видит оператор. */
export function ArchiveSection({ settings }: Props) {
  const { family, values, has, set, open, label, domainId, fresh } = settings;
  const t = useT();
  const go = useNav((s) => s.go);
  const { apps, kinds } = useSystem();
  const domain = useQuery({ ...unitQuery(domainId ?? ""), enabled: domainId !== null }).data;
  const keep = domain?.properties["keep"] as { metaDays?: number } | undefined;
  const byDomain = asFields(kinds.get(domain?.kind ?? "")?.schema).properties?.["keep"]?.properties?.["metaDays"];
  const days = keep?.metaDays ?? (typeof byDomain?.default === "number" ? byDomain.default : 30);
  if (!["motion", "tracker", "neural"].includes(family) || !has("recordTracks")) return null;
  const on = (name: string, byDefault: boolean) => (values[name] ?? byDefault) === true;
  const tracks = on("showTracks", false);
  const row = (
    name: "recordMask" | "recordTracks" | "showMask" | "showTracks" | "showTrackLifespan",
    byDefault: boolean,
  ) =>
    has(name) && (
      <SwitchRow
        // Как в старой: единица — в подписи
        label={name === "showTrackLifespan" ? t("det.arc.lifespanLabel") : label(name)}
        short={t(
          name === "showTrackLifespan"
            ? "det.arc.name.Lifespan"
            : name.endsWith("Mask")
              ? "det.arc.name.Mask"
              : "det.arc.name.Tracks",
        )}
        help={t(`det.arc.${name}`)}
        on={on(name, byDefault)}
        disabled={
          !open(name) ||
          (name === "showTrackLifespan" && !tracks) ||
          (name === "showTracks" && isShut(settings, "showTrackLifespan"))
        }
        onChange={(v) => {
          set(name, v, byDefault);
          // Без треков времени жизни не видно
          if (name === "showTracks" && !v) set("showTrackLifespan", false, false);
        }}
      />
    );
  return (
    <Section title={t("det.arc")}>
      <h5 className="dw-arc-h">{t("det.arc.record")}</h5>
      {family === "motion" && row("recordMask", true)}
      {row("recordTracks", true)}
      {!on("recordTracks", true) && (
        <div className="nt dw-arc-nt" role="status">
          {t("det.arc.noTracks")}
        </div>
      )}
      {!fresh && apps.some((a) => a.id === "sys") && (
        <p className="sub dw-arc-keep">
          <FormattedMessage
            id="det.arc.keep"
            values={{ days: t("det.arc.keepDays", { n: days }), b: (p) => <b>{p}</b> }}
          />{" "}
          <button
            type="button"
            className="lk"
            onClick={() =>
              go(
                { app: "sys", option: "keep.metaDays" },
                { link: true, ...(domainId !== null && { domain: domainId }) },
              )
            }
          >
            {t("det.arc.keepOpen")}
          </button>
        </p>
      )}
      <h5 className="dw-arc-h">{t("det.arc.show")}</h5>
      {family === "motion" && row("showMask", true)}
      {row("showTracks", false)}
      {row("showTrackLifespan", false)}
    </Section>
  );
}
