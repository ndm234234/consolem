import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { conditionCount, FIELDS, START, toggled, withoutValue, withValue, type Field } from "./conditions";
import { useExamples } from "./examples";
import { refine, useJournal } from "./state";
import { useTime } from "./useTime";
import type { Names } from "./words";

/** Условия поиска; без условий — примеры. */
export function Chips({ names }: { names: Names }) {
  const t = useT();
  const time = useTime();
  const { feature } = useSystem();
  const { conditions, typed, category, asked } = useJournal((s) => s);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(asked);
  useEffect(() => {
    if (asked === shown.current) return;
    shown.current = asked;
    box.current?.scrollIntoView({ block: "nearest" });
    const chip = [...(box.current?.children ?? [])].find((x) => x.classList.contains("pj-chip"));
    const first =
      chip?.firstElementChild instanceof HTMLButtonElement ? chip.firstElementChild : chip?.lastElementChild;
    if (first instanceof HTMLButtonElement) first.focus({ preventScroll: true });
  }, [asked]);
  const examples = useExamples(names);
  if (!feature("journalSearch"))
    return (
      <span className="pja-conds">
        <b>{t(`log.category.${category ?? "all"}`)}</b>
      </span>
    );
  const label: Record<Field, (v: string) => string> = {
    deviceId: names.type,
    actor: () => t("log.user"),
    kind: () => t("log.event"),
  };
  const value: Record<Field, (v: string) => string> = { deviceId: names.object, actor: names.actor, kind: names.kind };
  const { span, levels, texts, range, service } = conditions;
  const any = conditionCount(conditions) > 0;
  return (
    <div key={asked} ref={box} className="pja-conds" role="group" aria-label={t("log.conditions")}>
      <span className="pj-mu pja-conds-h">{any ? t("log.conditionsHead") : t("log.examplesHead")}</span>
      {!any &&
        examples.map((e) => (
          <button
            key={e.label}
            type="button"
            className="lk lk-act"
            onClick={() => {
              refine(() => e.conditions, { typed: "", text: "", event: null });
            }}
          >
            {e.label}
          </button>
        ))}
      {FIELDS.flatMap((f) =>
        (["only", "not"] as const).flatMap((how) =>
          conditions[how][f].map((v) => (
            <Chip
              key={`${f} ${v}`}
              label={label[f](v)}
              value={value[f](v)}
              hides={how === "not"}
              onFlip={() => {
                refine((c) => withValue(c, f, v, how === "not" ? "only" : "not"));
              }}
              onDrop={() => {
                refine((c) => withoutValue(c, f, v));
              }}
            />
          )),
        ),
      )}
      {levels.map((l) => (
        <Chip
          key={l}
          label={t("log.level")}
          value={names.level(l)}
          onDrop={() => {
            refine((c) => ({ ...c, levels: toggled(c.levels, l) }));
          }}
        />
      ))}
      {texts.map((x) => (
        <Chip
          key={`text ${x}`}
          label={t("log.text")}
          value={t("log.quoted", { x })}
          onDrop={() => {
            refine((c) => ({ ...c, texts: toggled(c.texts, x) }));
          }}
        />
      ))}
      {span && (
        <Chip
          label={t("log.period")}
          value={time.span(span.from, span.to)}
          onDrop={() => {
            refine((c) => ({ ...c, span: null }));
          }}
        />
      )}
      {(any || typed.trim() !== "" || range !== START.range || service) && (
        <Button
          small
          className="pja-reset"
          title={t("log.resetTip")}
          onClick={() => {
            refine(() => START, { typed: "", text: "", event: null });
            toast(t("log.resetDone"));
          }}
        >
          {t("log.resetAll")}
        </Button>
      )}
    </div>
  );
}

interface ChipProps {
  label: string;
  value: string;
  hides?: boolean;
  /** Показать только такие ↔ скрыть такие */
  onFlip?: () => void;
  onDrop: () => void;
}
function Chip({ label, value, hides = false, onFlip, onDrop }: ChipProps) {
  const t = useT();
  const text: ReactNode = (
    <span className="pja-v" title={value}>
      {value}
    </span>
  );
  return (
    <span className={hides ? "pj-chip ex acc-flash" : "pj-chip acc-flash"}>
      {onFlip ? (
        <button type="button" className="pja-cv" title={t(hides ? "log.flipOnly" : "log.flipHide")} onClick={onFlip}>
          <i>{label}</i> <b>{hides ? "≠" : "="}</b> {text}
        </button>
      ) : (
        <>
          <i>{label}:</i> {text}
        </>
      )}
      <button type="button" aria-label={t("log.drop")} title={t("log.drop")} onClick={onDrop}>
        <Icon name="x" />
      </button>
    </span>
  );
}
