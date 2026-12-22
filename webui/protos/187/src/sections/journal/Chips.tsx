import { useEffect, useRef } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { conditionCount, START, toggled } from "./conditions";
import { refine, useJournal } from "./state";

/** Слова поиска и «Сбросить всё». Остальные условия говорят сами кнопки фильтра. */
export function Chips() {
  const t = useT();
  const { feature } = useSystem();
  const { conditions, typed, category, asked } = useJournal((s) => s);
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(asked);
  useEffect(() => {
    if (asked === shown.current) return;
    shown.current = asked;
    box.current?.scrollIntoView({ block: "nearest" });
    // Первая метка — её крестик; меток нет — «Сбросить всё»
    const first = box.current?.firstElementChild;
    const button = first instanceof HTMLButtonElement ? first : first?.lastElementChild;
    if (button instanceof HTMLButtonElement) button.focus({ preventScroll: true });
  }, [asked]);
  if (!feature("journalSearch"))
    return (
      <span className="pja-conds">
        <b>{t(`log.category.${category ?? "all"}`)}</b>
      </span>
    );
  const { texts, range, service } = conditions;
  const any = conditionCount(conditions) > 0;
  if (!any && typed.trim() === "" && range === START.range && !service) return null;
  return (
    <div key={asked} ref={box} className="pja-conds" role="group" aria-label={t("log.conditions")}>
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

function Chip({ label, value, onDrop }: { label: string; value: string; onDrop: () => void }) {
  const t = useT();
  return (
    <span className="pj-chip acc-flash">
      <i>{label}:</i>{" "}
      <span className="pja-v" title={value}>
        {value}
      </span>
      <button type="button" aria-label={t("log.drop")} title={t("log.drop")} onClick={onDrop}>
        <Icon name="x" />
      </button>
    </span>
  );
}
