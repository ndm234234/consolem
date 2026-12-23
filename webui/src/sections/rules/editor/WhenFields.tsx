import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { withWindow } from "../model";
import { LogicChips, NumberInput } from "../parts";
import { useReference } from "../queries";

interface Props {
  content: RuleContent;
  onChange: (content: RuleContent) => void;
}
/** Любое событие или все и за какое время. У одного события связки нет. */
export function WhenLogic({ content: c, onChange }: Props) {
  const t = useT();
  const features = useReference()?.ruleFeatures ?? [];
  const any = c.whenLogic === "any";
  if (c.triggers.length < 2) return null;
  return (
    <>
      {features.includes("whenAny") && (
        <LogicChips
          label={t("rules.f.whenLogic")}
          value={any ? "any" : "all"}
          names={{ any: t("rules.when.any"), all: t("rules.when.all") }}
          onChange={(whenLogic) => onChange(withWindow({ ...c, whenLogic }))}
        />
      )}
      {!any && (
        <span className="rl-win">
          {t("rules.within")}{" "}
          <NumberInput
            label={t("rules.f.window")}
            min={1}
            max={3600}
            free
            value={c.windowSec}
            onChange={(windowSec) => onChange({ ...c, windowSec })}
          />{" "}
          {t("rules.sec")}
        </span>
      )}
    </>
  );
}
export function ManualOnly({ content: c, onChange }: Props) {
  const t = useT();
  return (
    <label className="rl-flag">
      <input
        type="checkbox"
        checked={c.runMode === "manual"}
        onChange={() => onChange({ ...c, runMode: c.runMode === "manual" ? "always" : "manual" })}
      />{" "}
      {t("rules.f.manualOnly")}
    </label>
  );
}
