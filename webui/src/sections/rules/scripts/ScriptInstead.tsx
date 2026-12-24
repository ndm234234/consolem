import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import type { UnitStep } from "../model";
import { scriptOfPath } from "./scriptOfPath";
import "./scripts.css";

/** «Запустить программу»: готовый файл из UserScripts выбирают в «Запустить скрипт», путь к нему искать не нужно. */
export function ScriptInstead({ step, onChange }: { step: UnitStep; onChange: (step: UnitStep) => void }) {
  const { kinds } = useSystem();
  const t = useT();
  const text = useText();
  const script = kinds.get("server")?.actions?.find((a) => a.id === "script" && a.ruleAction);
  if (!script) return null;
  const name = scriptOfPath(step.params["path"]);
  const { args } = step.params;
  const params = { ...(name && { script: name }), ...(args !== undefined && { args }) };
  return (
    <div className="sub rl-cond-sub scr-instead">
      <span>{t("script.step.instead", { action: text(script.label) })}</span>
      <Button small onClick={() => onChange({ ...step, action: script.id, params })}>
        {t("script.step.swap")}
      </Button>
    </div>
  );
}
