import { useState, type ReactNode } from "react";
import type { RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { fitsInterval } from "../../../form/rules/interval";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import type { Change } from "../changes";
import { ChangeTable } from "../ChangeTable";
import { allSteps, isControl, isScenario, modeOf } from "../model";
import { same } from "../rebase";
import { useReference } from "../queries";
import { usePage } from "../view";
import { fitsWait } from "../waits";
import { widest, wideSteps } from "../wide";
import { hasNotChosen, isEndless } from "../work/flow";
import { isRefused } from "../acsRelay";
import type { RuleWords } from "../words";

interface Props {
  /** null — правило новое */
  was: RuleContent | null;
  content: RuleContent;
  /** Имя правила или сценария */
  name: string;
  changes: readonly Change[];
  words: RuleWords;
  problems: readonly string[];
  /** С этим не применить и выключенным */
  blocks: readonly string[];
  /** Цели из нескольких доменов: для этого есть сценарий между камерами */
  crosses: boolean;
  /** Что будет после «Применить», если не то, что у правила */
  note?: string | undefined;
  onClose: () => void;
  onApply: () => Promise<void>;
}
/** План: что изменится и на что смотреть. */
export function PlanDialog(props: Props) {
  const { was, content, name, changes, words, problems, blocks, crosses, note, onClose, onApply } = props;
  const t = useT();
  const { can, kinds } = useSystem();
  const reference = useReference();
  const { open } = usePage();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = changes.length;
  const mode = modeOf(content);
  const toWork = mode === "work" && (!was || modeOf(was) !== "work");
  const error = problems.join("; ");
  // Правило с ошибкой применяют выключенным. Незаконченную ветку сценария — нет: на сервере ей не место.
  // Реле СКУД в «Управлять реле», интервал и срок «Дождаться конца» вне предела сервер тоже не примет
  const unfinished = hasNotChosen(content.steps);
  // Интервал в секундах, который уже лежит на сервере, он принял
  const inSeconds = !!reference?.ruleFeatures?.includes("everySec") || was?.runAt?.everySec !== undefined;
  const refused =
    isRefused(content, words.units, kinds) ||
    (content.start === "schedule" && !fitsInterval(content.runAt, inSeconds)) ||
    allSteps(content.steps).some((s) => isControl(s) && s.control === "after" && !fitsWait(s.sec));
  const mustFix = content.enabled || unfinished || refused;
  const block = (error !== "" && mustFix) || blocks.length > 0;
  // Галочка — за новое или изменённое широкое действие и за переход в «Работает»
  const wide = mode === "work" ? wideSteps(content, words) : [];
  const asked = wide.filter((x) => toWork || !was || !allSteps(was.steps).some((s) => same(s, x.step)));
  const top = widest(asked);
  const apply = async () => {
    setBusy(true);
    await onApply();
    setBusy(false);
  };
  return (
    <Dialog
      wide
      title={t("rules.plan", { name, n })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.back")}</Button>
          <Button primary busy={busy} disabled={block || (!!top && !sure)} onClick={() => void apply()}>
            {t("rules.apply", { n })}
          </Button>
        </>
      }
    >
      <ChangeTable changes={changes} before={t("rules.plan.was")} after={t("rules.plan.now")} />
      {blocks.map((x) => (
        <Warn key={x} text={x} />
      ))}
      {error && (
        <div className="nt bk-warn">
          {crosses && can("getScenarios") && (
            <>
              <button
                type="button"
                className="lk lk-act"
                onClick={() => {
                  onClose();
                  open({ type: "between" });
                }}
              >
                {t("rules.plan.between")}
              </button>{" "}
            </>
          )}
          <Icon name="triangle-alert" />{" "}
          {refused
            ? t("rules.plan.refused", { error })
            : `${t(unfinished ? "rules.plan.unfinished" : content.enabled ? "rules.plan.errOn" : "rules.plan.errOff")}: ${error}`}
        </div>
      )}
      {was && modeOf(was) === "watch" && mode === "work" && (
        <Warn
          text={t("rules.plan.live", {
            list:
              allSteps(content.steps)
                .filter((s) => !isControl(s))
                .map((s) => words.step(s, { content, params: true }))
                .join("; ") || "—",
          })}
        />
      )}
      {allSteps(content.steps).some(isEndless) && <Warn text={t("rules.work.endless")} />}
      {wide.map((x, i) => (
        <Warn key={i} text={t("rules.plan.wide", { name: words.stepBare(x.step), what: x.what })} />
      ))}
      {top && (
        <label className="rl-opt" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          <span>{t("rules.plan.wideOk", { what: top.what })}</span>
        </label>
      )}
      {/* Применить нельзя — обещать «после применения» нечего */}
      {!block && (
        <p className="sub" style={{ marginBlock: "10px 0" }}>
          {note ?? t(!was ? NEW[mode] : `${isScenario(content) ? "work" : "rules"}.plan.${mode}`)}
        </p>
      )}
    </Dialog>
  );
}
const NEW = { off: "rules.plan.newOff", watch: "rules.plan.newWatch", work: "rules.plan.newWork" } as const;

export function Warn({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="nt bk-warn" role="alert">
      <Icon name="triangle-alert" /> {text}
      {children && <div className="rl-warn-do">{children}</div>}
    </div>
  );
}
