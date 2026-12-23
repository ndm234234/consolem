import type { ObjectMode, Rule } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useModes } from "../modes/useModes";
import { useLists } from "../queries";
import { usePage } from "../view";

/** Режимы, которые выключают правило. Правит документ режимов, поэтому сразу. */
export function ModeFlags({ rule }: { rule: Rule | null }) {
  const t = useT();
  const { can } = useSystem();
  const { modes, current } = useLists();
  const { open } = usePage();
  const { change } = useModes();
  if (!can("getModes")) return null;
  const toggle = (m: ObjectMode, id: string) => {
    const off = m.off ?? { all: false, ruleIds: [] };
    const ruleIds = off.ruleIds.includes(id) ? off.ruleIds.filter((x) => x !== id) : [...off.ruleIds, id];
    void change(
      m.id,
      { off: { ...off, ruleIds } },
      t("rules.mode.ruleChanged", { name: m.name, rule: rule?.name ?? "" }),
    );
  };
  return (
    <fieldset className="rl-tags">
      <legend>{t("rules.offModes")}</legend>
      {modes.map((m) => (
        <label className="um-ck" key={m.id}>
          <input
            type="checkbox"
            checked={m.off?.all === true || (!!rule && (m.off?.ruleIds.includes(rule.id) ?? false))}
            disabled={m.off?.all === true || !rule || !can("putModes")}
            onChange={() => rule && toggle(m, rule.id)}
          />
          <span className="sch-sw" style={{ background: m.color ?? "var(--mu)" }} />
          <span>
            {m.name}
            {m.off?.all && (
              <>
                {" "}
                <span className="sub">{t("rules.offModes.all")}</span>
              </>
            )}
            {current?.modeId === m.id && (
              <>
                {" "}
                <span className="sub">{t("rules.offModes.now")}</span>
              </>
            )}
          </span>
        </label>
      ))}
      <p className="sub">
        {modes.some((m) => m.off?.all) && `${t("rules.offModes.allNote")} `}
        {!rule && `${t("rules.offModes.new")} `}
        {t("rules.offModes.hint")}{" "}
        <button type="button" className="lk" onClick={() => open({ type: "modes" })}>
          {t("rules.modes")}
        </button>
      </p>
    </fieldset>
  );
}
