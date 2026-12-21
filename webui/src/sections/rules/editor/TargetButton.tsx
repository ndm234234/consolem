import { useState } from "react";
import type { RuleTarget, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useNav } from "../../../core/nav/nav";
import { Icon } from "../../../ui/Icon";
import { isEmptyTarget } from "../model";
import { isGroup, type TargetUse } from "../targetWords";
import { WarnText } from "../../../ui/WarnText";
import type { RuleWords } from "../words";
import { ContentsDialog } from "./ContentsDialog";
import { TargetDialog } from "./TargetDialog";
import type { WhyNot } from "./pickRows";

interface Props {
  target: RuleTarget | null;
  /** Подходящие виды */
  kinds: readonly string[];
  words: RuleWords;
  use: TargetUse;
  /** Можно выбрать устройство события */
  fromEvent: boolean;
  /** Можно выбрать камеру объекта из события (прототип 177) */
  eventRef?: boolean;
  /** Подсказка «Устройство из события», если у команды она своя (прототип 177) */
  fromEventHint?: string;
  /** Фраза о камерах объектов события, если у части или у всех их нет */
  eventRefHint?: string;
  /** Событие пункта: у событий копирования записей хранилище — то, куда сервер копирует */
  event?: string;
  /** Почему объект нельзя выбрать; пусто — можно */
  whyNot?: WhyNot;
  onChange: (target: RuleTarget | null, units: readonly Unit[]) => void;
}
/** Над чем: объекты и области. */
export function TargetButton({
  target,
  kinds,
  words,
  use,
  fromEvent,
  eventRef = false,
  fromEventHint,
  eventRefHint,
  event = "",
  whyNot,
  onChange,
}: Props) {
  const t = useT();
  const go = useNav((s) => s.go);
  const [open, setOpen] = useState<"pick" | "contents" | null>(null);
  const chosen = isEmptyTarget(target) ? null : target;
  const only =
    chosen?.include.length === 1 && !chosen.exclude.length && !chosen.gone.length ? chosen.include[0] : undefined;
  const bad = chosen !== null && words.isBroken(chosen);
  const group = chosen !== null && isGroup(chosen);
  // Источник у событий копирования — отдельное поле «Хранилище-источник»: кнопка называет приёмник
  const hint = `${t(`rules.noun.pick.${/^replication\./.test(event) ? "replication" : words.noun(kinds)}`)}…`;
  const live = group && !bad && chosen.include.some((i) => i.area !== undefined);
  return (
    <div className="rl-f">
      <div className="rl-ref">
        <button
          type="button"
          className={bad ? "btn s rl-pick bad" : "btn s rl-pick"}
          title={chosen ? words.title(chosen, kinds, use) : hint}
          onClick={() => setOpen("pick")}
        >
          {chosen ? <WarnText text={words.target(chosen, kinds, use)} /> : hint}
        </button>
        {only && !bad && (
          <button
            type="button"
            className="lk rl-go"
            aria-label={t("rules.target.open")}
            title={t("rules.target.open")}
            onClick={() => go({ app: "hw", node: only.uid, tab: "gen" }, { link: true })}
          >
            <Icon name="external-link" />
          </button>
        )}
        {group && (
          <button type="button" className="lk lk-act rl-comp-lk" onClick={() => setOpen("contents")}>
            {t("rules.target.compN", { n: words.devices(chosen, kinds).length })}
          </button>
        )}
      </div>
      {live && <div className="sub rl-live">{t(`rules.noun.join.${words.noun(kinds)}`)}</div>}
      {open === "pick" && (
        <TargetDialog
          target={target}
          kinds={kinds}
          words={words}
          use={use}
          fromEvent={fromEvent}
          eventRef={eventRef}
          {...(fromEventHint !== undefined && { fromEventHint })}
          {...(eventRefHint !== undefined && { eventRefHint })}
          {...(whyNot && { whyNot })}
          onClose={() => setOpen(null)}
          onChange={onChange}
        />
      )}
      {open === "contents" && chosen && (
        <ContentsDialog
          target={chosen}
          kinds={kinds}
          words={words}
          use={use}
          onEdit={() => setOpen("pick")}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
