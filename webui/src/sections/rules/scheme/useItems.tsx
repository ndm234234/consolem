import { useState } from "react";
import type { Rule, RuleCondition, RuleContent, RuleTrigger } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { MenuEntry } from "../../../ui/Menu";
import { useConditionKinds } from "../editor/ConditionFields";
import { EventsDialog } from "../editor/EventsDialog";
import { EventSelect } from "../editor/EventSelect";
import { GroupedSelect } from "../editor/GroupedSelect";
import { AddPill } from "../editor/PlusSelect";
import { addTrigger, dropTrigger, sameDomain } from "../editor/triggers";
import { withTriggers } from "../model";
import { useReference } from "../queries";
import type { RuleWords } from "../words";
import type { Fresh, From, NodeWords, SchemeEdit } from "./edit";
import { ConditionDialog, LogicDialog, ModesDialog, StartDialog, TriggerDialog } from "./ItemDialogs";

type Opened = { from: From } & (
  | { what: "when"; index: number; item: RuleTrigger; isNew: boolean }
  | { what: "cond"; index: number; item: RuleCondition; isNew: boolean }
  | { what: "start" | "conds" | "modes" | "events" }
);
interface Props {
  content: RuleContent;
  rule: Rule | null;
  words: RuleWords;
  onChange: (content: RuleContent) => void;
  fresh: Fresh | null;
  /** Показать узел, который встал на место */
  show: (at: string) => void;
}
const MODES = "modes";
const ADD_COND = "add:cond";

/** Узлы схемы до шагов: события, запуск, условия, режимы. Их адреса — как у строк списка: «when:0», «cond:1». */
export function useItems({ content: c, rule, words, onChange, fresh, show }: Props) {
  const t = useT();
  const { can } = useSystem();
  const canAny = useReference()?.ruleFeatures?.includes("whenAny") ?? false;
  const kinds = useConditionKinds();
  const [opened, setOpened] = useState<Opened | null>(null);
  const close = () => setOpened(null);
  const from: From = { content: c, onChange };

  const parse = (at: string) => {
    const [what = "", index = ""] = at.split(":");
    return { what, index: Number(index) };
  };
  const open = (at: string) => {
    const { what, index } = parse(at);
    const trigger = c.triggers[index];
    const condition = c.conditions[index];
    if (what === "when" && trigger) setOpened({ from, what, index, item: trigger, isNew: false });
    else if (what === "cond" && condition) setOpened({ from, what, index, item: condition, isNew: false });
    else if (what === "start" || what === "conds" || what === "modes") setOpened({ from, what });
  };
  const remove = (at: string, { content: c, onChange }: From = from) => {
    const { what, index } = parse(at);
    // Фокус — на соседа, а без него — на рамку событий или на «+ Условие»
    const beside = (left: number, none: string) => show(left ? `${what}:${String(Math.min(index, left - 1))}` : none);
    if (what === "when") {
      onChange(dropTrigger(c, index));
      beside(c.triggers.length - 1, "start");
    } else if (what === "cond") {
      onChange({ ...c, conditions: c.conditions.toSpliced(index, 1) });
      beside(c.conditions.length - 1, ADD_COND);
    }
  };
  const nodeWords = (at: string): NodeWords => {
    const { what, index } = parse(at);
    const n = index + 1;
    if (what === "when") return { edit: `${t("rules.eventDlg.save")}…`, more: t("rules.eventDlg.more", { n }) };
    if (what === "cond") return { edit: `${t("rules.condDlg.save")}…`, more: t("rules.condDlg.more", { n }) };
    return {
      edit: t(
        what === "conds" ? "rules.condDlg.openLogic" : what === "modes" ? "rules.modesDlg.open" : "rules.startDlg.open",
      ),
    };
  };
  const menu = (at: string): MenuEntry[] => {
    const { what } = parse(at);
    return [
      { id: "open", label: nodeWords(at).edit, main: true, onPick: () => open(at) },
      { id: "gap", gap: true },
      {
        id: "remove",
        label: t(what === "when" ? "rules.eventDlg.remove" : "rules.condDlg.remove"),
        onPick: () => remove(at),
      },
    ];
  };
  const eventSelect = (label: string) => (
    <EventSelect
      label={label}
      value=""
      first={t("rules.addEventPick")}
      unknown=""
      words={words}
      onPick={(o) => setOpened({ from, what: "when", index: c.triggers.length, item: sameDomain(c, o), isNew: true })}
    />
  );
  const adders: Omit<SchemeEdit["adders"], "step"> = {
    event: (
      <div className="st-adds">
        <AddPill text={t("rules.flow.addEvent")}>{eventSelect(t("rules.addEvent"))}</AddPill>
        {canAny && (
          <button
            type="button"
            className="lk lk-act"
            title={t("rules.evp.btnTip")}
            onClick={() => setOpened({ from, what: "events" })}
          >
            {t("rules.evp.btn")}
          </button>
        )}
      </div>
    ),
    cond: (kinds.options.length > 0 || can("getModes")) && (
      <div className="st-adds">
        <AddPill text={t("rules.flow.addCond")}>
          <GroupedSelect
            ref={fresh?.at === ADD_COND ? fresh.take : undefined}
            label={t("rules.addCond")}
            value=""
            first={`${t("rules.addCond")}…`}
            unknown=""
            options={[
              ...kinds.options,
              ...(can("getModes") ? [{ id: MODES, label: t("rules.modesDlg.add"), group: t("rules.modes") }] : []),
            ]}
            onChange={(kind) =>
              setOpened(
                kind === MODES
                  ? { from, what: "modes" }
                  : { from, what: "cond", index: c.conditions.length, item: kinds.make(kind), isNew: true },
              )
            }
          />
        </AddPill>
      </div>
    ),
  };

  const view = () => {
    if (!opened) return null;
    const { from } = opened;
    const { content: c, onChange } = from;
    const common = { content: c, rule, onClose: close };
    if (opened.what === "when") {
      const { index, item, isNew } = opened;
      const withItem = (x: RuleTrigger) =>
        isNew ? addTrigger(c, x, canAny) : withTriggers(c, c.triggers.with(index, x));
      const at = `when:${String(index)}`;
      return (
        <TriggerDialog
          {...{ ...common, index, item, isNew, withItem }}
          onSave={(x) => {
            onChange(withItem(x));
            show(at);
          }}
          onRemove={() => remove(at, from)}
        />
      );
    }
    if (opened.what === "cond") {
      const { index, item, isNew } = opened;
      const withItem = (x: RuleCondition) => ({
        ...c,
        conditions: isNew ? [...c.conditions, x] : c.conditions.with(index, x),
      });
      const at = `cond:${String(index)}`;
      return (
        <ConditionDialog
          {...{ ...common, index, item, isNew, withItem }}
          onSave={(x) => {
            onChange(withItem(x));
            show(at);
          }}
          onRemove={() => remove(at, from)}
        />
      );
    }
    if (opened.what === "events") return <EventsDialog content={c} words={words} onChange={onChange} onClose={close} />;
    if (opened.what === "modes") return <ModesDialog rule={rule} onClose={close} />;
    const { what } = opened;
    const save = (next: RuleContent) => {
      onChange(next);
      show(what);
    };
    return what === "conds" ? (
      <LogicDialog content={c} onSave={save} onClose={close} />
    ) : (
      <StartDialog {...common} onSave={save} />
    );
  };
  return { open, remove, words: nodeWords, menu, adders, eventSelect, dialog: view() };
}
