import { useMemo, useState } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../../core/i18n/I18n";
import { Help, NumberRow, Section, SwitchRow } from "../../../form/detectors/rows";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import { Select } from "./KindField";
import type { Kind } from "./useKind";

/** Разделы лиц и номеров (пробел C18): живость и атрибуты лица, страны номеров, признаки автомобиля, фильтр повторов. */
export function FaceFields({ kind }: { kind: Kind }) {
  return (
    <>
      <Liveness kind={kind} />
      <FaceAttributes kind={kind} />
      <Countries kind={kind} />
      <VehicleAttributes kind={kind} />
      <RepeatFilter kind={kind} />
    </>
  );
}

function Liveness({ kind }: { kind: Kind }) {
  const t = useT();
  const p = kind.sub("liveness.algorithm");
  if (!kind.prop("liveness") || !p) return null;
  const threshold = kind.sub("liveness.threshold");
  const v = kind.get("liveness.threshold");
  return (
    <Section title={t("det.k.liveness")}>
      <Select
        kind={kind}
        path="liveness.algorithm"
        p={p}
        label={t("det.k.liveness.algorithm")}
        help={t("det.k.liveness.help")}
        names={{
          none: t("det.k.none"),
          photo1: t("det.k.liveness.photo1"),
          photo2: t("det.k.liveness.photo2"),
          photo3: t("det.k.liveness.photo3"),
          complex: t("det.k.liveness.complex"),
        }}
      />
      {kind.get("liveness.algorithm") !== "none" && threshold && (
        <NumberRow
          label={t("det.k.liveness.threshold")}
          unit="%"
          help={t("det.k.liveness.thresholdHelp")}
          min={threshold.minimum ?? 1}
          max={threshold.maximum ?? 100}
          strict
          disabled={!kind.open("liveness")}
          value={typeof v === "number" ? v : undefined}
          onChange={(n) => kind.set("liveness.threshold", n)}
        />
      )}
    </Section>
  );
}

function FaceAttributes({ kind }: { kind: Kind }) {
  const t = useT();
  const algorithm = kind.sub("faceAttributes.algorithm");
  if (!kind.prop("faceAttributes")) return null;
  return (
    <Section title={t("det.k.faceAttributes")}>
      {kind.sub("faceAttributes.ageGender") && (
        <SwitchRow
          label={t("det.k.ageGender")}
          on={kind.get("faceAttributes.ageGender") === true}
          help={t("det.k.ageGender.help")}
          disabled={!kind.open("faceAttributes")}
          onChange={(on) => kind.set("faceAttributes.ageGender", on)}
        />
      )}
      {algorithm && (
        <Select
          kind={kind}
          path="faceAttributes.algorithm"
          p={algorithm}
          label={t("det.k.faceAttributes.algorithm")}
          help={t("det.k.faceAttributes.help")}
          names={{ none: t("det.k.none"), fast: t("det.k.attr.fast"), accurate: t("det.k.attr.accurate") }}
        />
      )}
    </Section>
  );
}

function VehicleAttributes({ kind }: { kind: Kind }) {
  const t = useT();
  if (!kind.prop("vehicleAttributes")) return null;
  return (
    <Section title={t("det.k.vehicleAttributes")}>
      <SwitchRow
        label={t("det.k.vehicleAttributes.on")}
        on={kind.get("vehicleAttributes") === true}
        help={t("det.k.vehicleAttributes.help")}
        disabled={!kind.open("vehicleAttributes")}
        onChange={(on) => kind.set("vehicleAttributes", on)}
      />
    </Section>
  );
}

function RepeatFilter({ kind }: { kind: Kind }) {
  const t = useT();
  if (!kind.prop("repeatFilter")) return null;
  const plate = kind.prop("countries") !== null || kind.prop("vehicleAttributes") !== null;
  const on = kind.get("repeatFilter.enabled") === true;
  const number = (key: "similarity" | "periodSec") => {
    const p = kind.sub(`repeatFilter.${key}`);
    const v = kind.get(`repeatFilter.${key}`);
    return (
      p && (
        <NumberRow
          label={t(key === "similarity" ? "det.k.repeat.similarity" : "det.k.repeat.period")}
          unit={key === "similarity" ? "%" : t("det.k.unit.sec")}
          help={key === "similarity" ? t("det.k.repeat.similarityHelp") : undefined}
          min={p.minimum ?? 1}
          max={p.maximum ?? 3600}
          strict
          disabled={!kind.open("repeatFilter")}
          value={typeof v === "number" ? v : undefined}
          onChange={(n) => kind.set(`repeatFilter.${key}`, n)}
        />
      )
    );
  };
  return (
    <Section title={t("det.k.repeat")}>
      <SwitchRow
        field="repeatFilter.enabled"
        label={t("det.k.repeat.on")}
        on={on}
        help={t(plate ? "det.k.repeat.plateHelp" : "det.k.repeat.faceHelp")}
        disabled={!kind.open("repeatFilter")}
        onChange={(next) => kind.set("repeatFilter.enabled", next)}
      />
      {on && !plate && number("similarity")}
      {on && number("periodSec")}
    </Section>
  );
}

/** Действующие коды ISO 3166-1 alpha-2: устаревших кодов (DD, YD…) и не стран (EU, QO…) в списке нет. */
const ISO =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );
// «ё» ищется как «е»: без двух точек над буквой
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\u0308/g, "");

/** Названия стран — из браузера (Intl.DisplayNames): сервер отдаёт только двухбуквенные коды. */
export function useCountries(): readonly (readonly [string, string])[] {
  const { locale } = useIntl();
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      return [];
    }
    return ISO.flatMap((c) => {
      const n = names.of(c);
      return n && n !== c ? [[c, n] as const] : [];
    }).sort((a, b) => a[1].localeCompare(b[1], locale));
  }, [locale]);
}

function Countries({ kind }: { kind: Kind }) {
  const t = useT();
  const { locale } = useIntl();
  const all = useCountries();
  const [query, setQuery] = useState("");
  const p = kind.prop("countries");
  // Порядок строк не меняется, пока раздел открыт: выбранные на сервере к открытию — первыми
  const [first] = useState(() => {
    const v = kind.raw("countries");
    return new Set(Array.isArray(v) ? v.map(String) : []);
  });
  if (!p) return null;
  const v = kind.get("countries");
  const picked = new Set(Array.isArray(v) ? v.map(String) : []);
  const max = p.maxItems;
  const q = norm(query.trim());
  const odd = [...new Set([...picked, ...first])]
    .filter((c) => !all.some(([code]) => code === c))
    .map((c) => [c, t("det.k.countries.odd", { code: c })] as const);
  const rows = [...odd, ...all]
    .filter(([c, n]) => !q || norm(n).includes(q) || c.toLowerCase().includes(q))
    .sort((a, b) => Number(first.has(b[0])) - Number(first.has(a[0])) || a[1].localeCompare(b[1], locale));
  const toggle = (code: string, on: boolean) => {
    if (on && max !== undefined && picked.size >= max) {
      toast(t("det.k.countries.limit"));
      return;
    }
    const next = new Set(picked);
    if (on) next.add(code);
    else next.delete(code);
    kind.set("countries", next.size ? [...next].sort() : undefined);
  };
  return (
    <Section title={t("det.k.countries")}>
      <div className="dw-f">
        <div className="dfx-ch">
          <span>{t("det.k.countries.count", { n: picked.size })}</span>
          <Button
            small
            disabled={!picked.size || !kind.open("countries")}
            onClick={() => kind.set("countries", undefined)}
          >
            {t("det.k.countries.clear")}
          </Button>
        </div>
        <div className="sq dfx-cq">
          <input
            value={query}
            placeholder={t("det.k.countries.find")}
            aria-label={t("det.k.countries.find")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="dfx-cl">
          {!all.length && <p className="sub">{t("det.k.countries.noNames")}</p>}
          {all.length > 0 && !rows.length && <p className="sub">{t("common.nothing")}</p>}
          {rows.map(([code, name]) => (
            <label key={code} className="dfx-c">
              <input
                type="checkbox"
                checked={picked.has(code)}
                disabled={!kind.open("countries")}
                onChange={(e) => toggle(code, e.target.checked)}
              />
              <span>{name}</span>
              <small>{code}</small>
            </label>
          ))}
        </div>
        <Help>{t("det.k.countries.help")}</Help>
        {max !== undefined && picked.size >= max && <Help>{t("det.k.countries.max", { n: max })}</Help>}
      </div>
    </Section>
  );
}
