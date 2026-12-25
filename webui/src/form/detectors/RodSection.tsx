import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import type { Settings } from "./family";
import { hasRods, newRod, onOneLine, RODS_MAX, rodsOf, type Rod } from "./marks";
import { Help, NumberInput, Section, SwitchRow } from "./rows";
import type { Marks } from "./useMarks";

/** Калибровка перспективы: рейки трекера. */
export function RodSection({ settings, marks }: { settings: Settings; marks: Marks }) {
  const t = useT();
  const { values, has, set, open } = settings;
  const locked = !open("levelingRods");
  if (!hasRods(settings)) return null;
  const rods = rodsOf(values);
  const byRods = values["objectCalibration"] === true;
  const save = (next: readonly Rod[]) => set("levelingRods", next.length ? next : undefined);
  const warning =
    rods.length > 0 && rods.length < 3
      ? t("det.rod.few")
      : onOneLine(rods)
        ? t("det.rod.oneLine")
        : byRods && !rods.length && t("det.rod.noTracks");
  return (
    <Section title={t("det.rods")}>
      {has("objectCalibration") && (
        <SwitchRow
          apart
          label={t("det.rod.use")}
          help={t("det.rod.useHelp")}
          on={byRods}
          disabled={!open("objectCalibration")}
          onChange={(on) => set("objectCalibration", on, false)}
        />
      )}
      {warning && (
        <div className="nt part" role="status">
          {warning}
        </div>
      )}
      <Help>{t("det.rod.help")}</Help>
      {rods.length > 0 ? (
        <div className="dw-rods">
          {rods.map((rod, i) => (
            <div key={i} className={marks.selected === `rod:${i}` ? "dw-rod-r on" : "dw-rod-r"}>
              <button type="button" className="lk" onClick={() => marks.select(`rod:${i}`)}>
                {t("det.rod.name", { n: i + 1 })}
              </button>
              <span className="dw-in">
                <NumberInput
                  strict
                  label={t("det.rod.height")}
                  min={0.1}
                  max={10}
                  step={0.1}
                  disabled={locked}
                  value={rod.heightM}
                  onChange={(n) => {
                    if (n !== undefined) save(rods.with(i, { ...rod, heightM: Math.round(n * 10) / 10 }));
                  }}
                />
                <span>{t("det.meters")}</span>
              </span>
              {!locked && (
                <Button
                  small
                  className="dw-del"
                  aria-label={t("det.rod.remove")}
                  title={t("det.rod.remove")}
                  onClick={() => {
                    save(rods.toSpliced(i, 1));
                    marks.select(null);
                  }}
                >
                  <Icon name="trash" />
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="sub">{t("det.rod.none")}</p>
      )}
      <div className="dw-row">
        {!locked && rods.length < RODS_MAX && (
          <Button
            small
            onClick={() => {
              save([...rods, newRod(rods.length)]);
              marks.added(`rod:${rods.length}`);
            }}
          >
            <Icon name="plus" />
            {t("det.rod.add")}
          </Button>
        )}
      </div>
    </Section>
  );
}
