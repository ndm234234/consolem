import { useState } from "react";
import type { Rule, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { systemKey } from "../catalog";
import { allSteps, contentOf, isScenario, isSystemStep } from "../model";
import { useLists, useReference } from "../queries";
import { useProblems } from "../ruleIssue";
import { useTimeCondition } from "../useTimeCondition";
import type { RuleWords } from "../words";
import type { StepContext } from "../editor/context";
import { ruleScheme } from "./fromRule";
import { Scheme } from "./Scheme";
import { SchemeEditor } from "./SchemeEditor";
import "./schemeSkeleton.css";

interface Props {
  content: RuleContent;
  /** null — правила на сервере ещё нет */
  rule: Rule | null;
  words: RuleWords;
  /** Отказы сервера о событиях, условиях и действиях: их карточек на экране нет */
  errors: readonly string[];
  /** Ход правят на схеме. Нет — она только показывает */
  edit?: (StepContext & { onChange: (content: RuleContent) => void }) | undefined;
}

const SKELETON_WIDTHS = ["56%", "72%", "64%", "78%", "52%", "68%"] as const;

/** Скелетон схемы, пока не загрузились имена заданий и объектов (words.ready). */
export function SchemeSkeleton({ count }: { count: number }) {
  const t = useT();
  const n = Math.min(Math.max(count, 3), SKELETON_WIDTHS.length);
  return (
    <div className="rch rch-skel" role="status" aria-busy="true" aria-label={t("rules.flow")}>
      {Array.from({ length: n }, (_, i) => (
        <div className="rch-skel-step" key={i}>
          {i > 0 && <div className="rch-skel-link" aria-hidden="true" />}
          <div className="rch-skel-node" aria-hidden="true">
            <span className="rch-skel-ico" />
            <span className="rch-skel-bar" style={{ inlineSize: SKELETON_WIDTHS[i] }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Схема вместо карточек «Если», «При условии» и «То». */
export function SchemeCard(props: Props) {
  const t = useT();
  return (
    <section className="card" aria-label={t("rules.flow")}>
      <div className="cb">
        <SchemeBody {...props} />
      </div>
    </section>
  );
}

export function SchemeBody({ content, rule, words, errors, edit }: Props) {
  const t = useT();
  const { rules, modes } = useLists();
  const check = useProblems(words, [content]);
  const time = useTimeCondition(words);
  const condAny = useReference()?.ruleFeatures?.includes("condAny") ?? false;
  const id = rule?.id;
  const ruleKey = id ?? "new";

  // Запоминаем, что для текущего правила имена уже приходили — при правках в редакторе
  // не сбрасываем SchemeEditor в скелетон, но при открытии/переключении правила ждём words.ready.
  const [settledKey, setSettledKey] = useState<string | null>(words.ready ? ruleKey : null);
  if (words.ready && settledKey !== ruleKey) {
    setSettledKey(ruleKey);
  }
  const waitingNames = !words.ready && settledKey !== ruleKey;

  const runs = (r: Rule) =>
    allSteps(r.steps).some((s) => isSystemStep(s) && systemKey(s) === "rule.runrule" && s.ruleId === id);
  const items = waitingNames
    ? []
    : ruleScheme(content, {
        t,
        words,
        time,
        was: rule && contentOf(rule),
        problems: check.items(content, id ?? null),
        callers: id === undefined ? [] : rules.filter((r) => r.id !== id && runs(r)),
        modes: id === undefined ? [] : modes.filter((m) => !m.off?.all && m.off?.ruleIds.includes(id)),
        edit: edit && { condAny },
      });

  return (
    <>
      {errors.map((text) => (
        <div className="nt err" role="alert" key={text}>
          {text}
        </div>
      ))}
      {waitingNames ? (
        <SchemeSkeleton count={content.steps.length + 1} />
      ) : edit ? (
        <SchemeEditor {...edit} rule={rule}>
          <div className="rch">
            <Scheme items={items} />
          </div>
        </SchemeEditor>
      ) : (
        <div className="rch">
          <Scheme items={items} />
        </div>
      )}
      {isScenario(content) && <p className="sub rch-note">{t("rules.work.hint")}</p>}
      {!(edit && isScenario(content)) && (
        <p className="sub rch-note">
          {t(edit ? "rules.flow.editNote" : isScenario(content) ? "rules.work.note" : "rules.flow.note")}
        </p>
      )}
    </>
  );
}
