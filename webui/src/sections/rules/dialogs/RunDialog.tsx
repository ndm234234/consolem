import { useState } from "react";
import { createAction } from "../../../core/api/action";
import { runRule } from "../../../core/api/gen/contract";
import type { Rule, RuleFire, RuleRunRequest, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useNow } from "../../../core/now";
import { Confirm } from "../../../ui/Confirm";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { useExample } from "../editor/useExample";
import { branchesOf, isControl, isMuted, isUnitStep } from "../model";
import { useAct } from "../queries";
import { doneOf } from "../useFires";
import { showFire, usePage } from "../view";
import type { RuleWords } from "../words";
import { useTrial } from "./useTrial";

const NAMES = 4;
const flat = (steps: readonly RuleStep[], depth = 0): { step: RuleStep; depth: number }[] =>
  steps.flatMap((step) => [{ step, depth }, ...branchesOf(step).flatMap(([, list]) => flat(list, depth + 1))]);

/** «Запустить сейчас»: действия — на живых устройствах, поэтому сначала видно, какие и выполнятся ли. */
export function RunDialog({ rule, words, onClose }: { rule: Rule; words: RuleWords; onClose: () => void }) {
  const t = useT();
  const act = useAct();
  const { openTab } = usePage();
  const now = useNow(30_000);
  const fill = useExample(rule, rule, words);
  const { unmet, down, tail } = useTrial(rule, words);
  const [run] = useState(() => createAction<RuleRunRequest, RuleFire>((body) => runRule(rule.id, body)));
  const some = (list: readonly string[]) =>
    list.length > NAMES
      ? t("rules.target.more", { names: list.slice(0, NAMES - 1).join(", "), n: list.length - NAMES + 1 })
      : list.join(", ");
  const names = (s: RuleStep): string => {
    if (!isUnitStep(s) || !s.target) return "";
    const kinds = words.actionKinds(s.action);
    const list = s.target.fromEvent ? [] : words.devices(s.target, kinds).map((u) => u.name);
    return list.length ? some(list) : words.target(s.target, kinds);
  };
  const start = async () => {
    const res = await act(["ruleFires", "rulePrompts"], () => run({}));
    if (!res) return;
    const fire = res.value;
    showFire(fire);
    openTab({ type: "rule", id: rule.id }, "runs");
    const failed = fire.checks.find((c) => !c.ok);
    if (fire.result === "skip") toast(t("rules.ranSkip", { why: failed ? tail(failed) : "" }));
    else toast(t("rules.ran", { result: rule.logOnly ? "watch" : fire.result, ...doneOf(fire) }));
  };
  return (
    <Confirm
      title={t("rules.runTitle", { name: rule.name })}
      action={t("rules.runDo")}
      warn={down.length > 0 && !rule.logOnly ? t("rules.runDown", { list: some(down) }) : undefined}
      off={unmet.length ? t("rules.runOff") : undefined}
      onConfirm={() => void start()}
      onClose={onClose}
    >
      {unmet.length > 0 && (
        <div className="nt bk-warn" role="alert">
          <Icon name="triangle-alert" />{" "}
          {`${unmet.map((what) => t("rules.runCond", { what })).join("; ")} — ${t("rules.runSkip")}`}
        </div>
      )}
      {isMuted(rule, now) && <p className="sub">{t("rules.runMuted")}</p>}
      <p>{t(rule.logOnly ? "rules.runWatch" : "rules.runActs")}</p>
      <ul className="bk-del">
        {flat(rule.steps).map(({ step, depth }, i) => (
          <li key={i}>
            {"↳ ".repeat(depth) +
              [words.stepBare(step, isControl(step) ? fill : undefined, rule), names(step)].filter(Boolean).join(" · ")}
          </li>
        ))}
      </ul>
    </Confirm>
  );
}
