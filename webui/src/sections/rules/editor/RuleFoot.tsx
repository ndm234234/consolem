import { useEffect } from "react";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { toast } from "../../../ui/toasts";
import type { Change } from "../changes";
import { useChanges } from "../useChanges";
import { view } from "../view";
import type { RuleWords } from "../words";
import type { ObjectEdits } from "../work/objects";
import { PlanDialog } from "./PlanDialog";

interface Props {
  was: RuleContent;
  content: RuleContent;
  words: RuleWords;
  /** Что не так с правилом */
  problems: readonly string[];
  /** Цели из нескольких доменов, а шагу это нельзя */
  crosses: boolean;
  /** Окно плана открыто */
  open: boolean;
  onOpen: (open: boolean) => void;
  onReset: () => void;
  onApply: () => Promise<void>;
  creating?: boolean;
  /** Сценарий: его объект меняют тем же планом */
  object?: (Pick<ObjectEdits, "name" | "changes" | "blocks"> & { created?: string; note?: string }) | undefined;
}
const SHOWN = 2;
const NONE: readonly string[] = [];
/** Подвал правки: сколько изменено, сброс и план. */
export function RuleFoot({
  was,
  content,
  words,
  problems,
  crosses,
  open,
  onOpen,
  onReset,
  onApply,
  creating = false,
  object,
}: Props) {
  const t = useT();
  const diff = useChanges(words)(was, content);
  const created: Change = {
    label: t("rules.c.created"),
    before: "—",
    after: object?.created ?? t("rules.c.willCreate", { name: content.name }),
  };
  const name = t("rules.f.name");
  const own = object ? [...object.changes, ...diff.filter((c) => c.label !== name)] : diff;
  const changes = creating ? [created, ...own.filter((c) => c.label !== name)] : own;
  const title = object?.name ?? content.name;
  const n = changes.length;
  const unapplied = JSON.stringify({ name: title, changes });
  useEffect(() => {
    view.setState({ unapplied: JSON.parse(unapplied) as ReturnType<typeof view.getState>["unapplied"] });
  }, [unapplied]);
  return (
    <div className="main-actions bk-foot card-foot">
      <span className="sub bk-foot-text">
        {t("rules.unapplied")}: <b>{n}</b>{" "}
        {`${t("rules.changesN", { n })} — ${changes
          .slice(0, SHOWN)
          .map((c) => c.label)
          .join(", ")}${n > SHOWN ? "…" : ""}`}
      </span>
      <span className="tfoot-gap" />
      <Button
        small
        onClick={() => {
          onReset();
          toast(t("rules.draftReset"));
        }}
      >
        {t("common.reset")}
      </Button>
      <Button small primary onClick={() => onOpen(true)}>
        {t("card.showPlan", { n })}
      </Button>
      {open && (
        <PlanDialog
          was={creating ? null : was}
          content={content}
          name={title}
          blocks={object?.blocks ?? NONE}
          changes={changes}
          words={words}
          problems={problems}
          crosses={crosses}
          note={object?.note}
          onClose={() => onOpen(false)}
          onApply={onApply}
        />
      )}
    </div>
  );
}
