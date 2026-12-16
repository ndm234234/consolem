import { useState } from "react";
import type { Rule } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useDeletions } from "../../../core/deletion/deletion";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { isScenario, modeOf, type RuleMode } from "../model";
import { useLists } from "../queries";
import { useIssues } from "../ruleIssue";
import { useRuleActions } from "../useRuleActions";
import { clearMarks, useView } from "../view";
import { wideSteps } from "../wide";
import { useRuleWords } from "../words";
import { WideNote } from "./WideNote";

interface Props {
  ids: readonly string[];
  mode: RuleMode;
  onClose: () => void;
}
/** Состояние отмеченных правил: кого изменим, кого пропустим. */
export function StateDialog({ ids, mode, onClose }: Props) {
  const t = useT();
  const { rules } = useLists();
  const { setMode } = useRuleActions();
  const pending = useDeletions();
  const list = rules.filter((r) => ids.includes(r.id));
  const words = useRuleWords(list);
  const issuesOf = useIssues(words, list);
  const [sure, setSure] = useState(false);
  const draft = useView((s) => s.draft);
  const skip = (r: Rule) => {
    if (r.id === draft?.id) return t("rules.skip.draft");
    if (pending.some((p) => p.ids.includes(r.id))) return t("rules.skip.pending");
    // Его запуски просто ждали бы: в меню самого сценария этого состояния тоже нет
    if (mode === "watch" && isScenario(r)) return t("rules.skip.scenario");
    if (modeOf(r) === mode) return t(`rules.skip.${mode}`);
    return mode !== "off" && issuesOf(r).length ? t("rules.skip.broken") : null;
  };
  const go = list.filter((r) => skip(r) === null).map((r) => r.id);
  const wide = mode === "work" ? list.filter((r) => skip(r) === null && wideSteps(r, words).length) : [];
  const apply = () => {
    onClose();
    clearMarks();
    void setMode(go, mode);
  };
  return (
    <Dialog
      wide
      title={t("rules.stateTitle", { mode: t(`rules.stateVerb.${mode}`), n: list.length })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.back")}</Button>
          <Button primary disabled={!go.length || (wide.length > 0 && !sure)} onClick={apply}>
            {t("rules.stateDo", { n: go.length })}
          </Button>
        </>
      }
    >
      <table className="bk-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t("rules.over.rule")}</th>
            <th>{t("rules.stateWas")}</th>
            <th>{t("rules.stateNow")}</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={r.id}>
              <td className="bk-num">{i + 1}</td>
              <td>{r.name}</td>
              <td className="bk-note">{t(`rules.mode.${modeOf(r)}`)}</td>
              <td>
                {skip(r) === null ? <b>{t(`rules.mode.${mode}`)}</b> : <span className="bk-note">{skip(r)}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {go.length < list.length && (
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {t("rules.skip")}
        </div>
      )}
      {wide.length > 0 && <WideNote rules={wide} words={words} sure={sure} onSure={setSure} />}
    </Dialog>
  );
}
