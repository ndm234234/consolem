import { Fragment, type ReactNode } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { nav, useNav } from "../../core/nav/nav";
import { askNewRule } from "../../core/nav/newRule";
import { ruleState } from "../rules/ruleState";
import type { Row } from "./recording";
import { rulePlace } from "./rulePlace";
import type { RecordingRule } from "./useRulesOf";

interface Props {
  unit: Unit;
  row: Row;
  rules: readonly RecordingRule[];
  gap: (text: ReactNode) => ReactNode;
}
/** Режим «Только по правилу»: какие правила пишут камеру в это хранилище; таких нет — чего не хватает. */
export function ByRule({ unit, row, rules, gap }: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { can, kinds } = useSystem();
  // Правило без хранилища пишет в основное
  const into = rules.filter((r) => r.archives.some((id) => id === row.archiveId || (id === "" && row.main)));
  const on = into.filter(({ rule }) => ruleState(rule) === "on");
  const links = (list: readonly RecordingRule[]) =>
    list.map(({ rule }, i) => (
      <Fragment key={rule.id}>
        {i > 0 && ", "}
        <button type="button" className="lk" onClick={() => go(rulePlace(rule.id), { link: true })}>
          «{rule.name}»
        </button>
      </Fragment>
    ));
  if (!can("listRules")) return null;
  const records = kinds.get(unit.kind)?.actions?.some((a) => a.id === "record" && a.ruleAction) === true;
  // Отмена вернёт к этой же странице
  const create = () =>
    askNewRule({
      start: "event",
      from: "record",
      match: { archive: row.archiveId },
      unit: unit.uid,
      note: "rules.seed.camera",
      back: nav.getState().place,
    });
  return (
    <>
      {on.length ? (
        <>
          {t("acam.why.rule", { n: on.length })} {links(on)}
          {". "}
        </>
      ) : (
        gap(
          into.length ? (
            <>
              {t("scam.ruleOff", { n: into.length })} {links(into)}
            </>
          ) : (
            t("scam.noRule")
          ),
        )
      )}
      {records && can("createRule") && isWritable(unit, "recordMode") && (
        <button type="button" className="lk" onClick={create}>
          {t("scam.newRule")}
        </button>
      )}
    </>
  );
}
