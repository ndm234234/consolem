import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useT } from "../../core/i18n/I18n";
import { nav, useNav } from "../../core/nav/nav";
import { parsePage } from "../../core/nav/rulesPage";
import { rulesQuery } from "../../core/rules";
import { Confirm } from "../../ui/Confirm";
import { lazyPart } from "../../ui/lazyPart";
import { ChangeItem } from "./ChangeTable";
import { dropDraft, losesDraft, useView } from "./view";

const NewRule = lazyPart(async () => (await import("./dialogs/NewDialog")).NewRuleWizard);

/** Что раздел показывает и вне себя. */
export function RulesBackground() {
  const started = useView((s) => s.dialog?.type === "new" || Object.keys(s.newRule).length > 0);
  return (
    <>
      <DraftKeeper />
      {started && <NewRule />}
    </>
  );
}

const LISTED = 5;
/** Черновик правила ждёт в любом разделе. Переход к другому правилу — с вопросом. */
function DraftKeeper() {
  const t = useT();
  const held = useNav((s) => s.heldDraft);
  const id = useView((s) => s.draft?.id);
  const isNew = useView((s) => parsePage(s.draft?.option).type === "newWork");
  const { name, changes } = useView((s) => s.unapplied);
  const { data: rules } = useQuery({ ...rulesQuery, enabled: !!id });
  // Правило удалили: применять правку некуда
  const gone = !!id && !!rules && !rules.some((r) => r.id === id);
  useEffect(() => {
    if (gone) dropDraft();
  }, [gone]);
  useEffect(() => {
    nav.setState({ draftGuard: losesDraft });
    return () => nav.setState({ draftGuard: null, heldDraft: null });
  }, []);
  if (!held) return null;
  return (
    <Confirm
      title={t("rules.leave.ruleTitle")}
      action={t("rules.leave.go")}
      cancel={t("rules.leave.stay")}
      onConfirm={() => {
        dropDraft();
        held();
      }}
      onClose={() => nav.setState({ heldDraft: null })}
    >
      <p>{t(isNew ? "work.leave" : "rules.leave.rule", { name, n: changes.length })}</p>
      <ul className="bk-del">
        {changes.slice(0, LISTED).map((c, i) => (
          <ChangeItem key={i} change={c} />
        ))}
      </ul>
    </Confirm>
  );
}
