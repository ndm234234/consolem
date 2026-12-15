import { useState } from "react";
import type { ObjectMode } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Marked } from "../../../ui/Marked";
import { isScenario } from "../model";
import { useLists } from "../queries";
import { useRuleWords } from "../words";

type Off = NonNullable<ObjectMode["off"]>;
interface Props {
  mode: ObjectMode;
  onSave: (off: Off) => void;
  onClose: () => void;
}
/** Что выключает режим: все правила или выбранные. */
export function OffDialog({ mode, onSave, onClose }: Props) {
  const t = useT();
  const { rules, all: known } = useLists();
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState(
    () => new Set(mode.off?.ruleIds.filter((id) => rules.some((r) => r.id === id)) ?? []),
  );
  // Сценарии задач в списке не показаны: их выбор остаётся прежним
  const hidden = (mode.off?.ruleIds ?? []).filter((id) => known.some((r) => r.id === id && isScenario(r)));
  const [q, setQ] = useState("");
  const words = useRuleWords(rules);
  const found = rules.filter((r) =>
    `${r.name} ${words.summary(r, true)}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const every = found.length > 0 && found.every((r) => picked.has(r.id));
  const mark = (ids: readonly string[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids)
      if (on) next.add(id);
      else next.delete(id);
    setPicked(next);
  };
  return (
    <Dialog
      wide
      title={t("rules.mode.offTitle", { name: mode.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            primary
            disabled={!all && !picked.size}
            title={!all && !picked.size ? t("rules.mode.pickOne") : undefined}
            onClick={() => {
              onClose();
              onSave({ all, ruleIds: [...picked, ...hidden] });
            }}
          >
            {t("rules.mode.done")}
          </Button>
        </>
      }
    >
      <fieldset className="msw">
        <legend className="asst-sr">{t("rules.mode.offWhat")}</legend>
        {([true, false] as const).map((x) => (
          <label key={String(x)} className="msw-o">
            <input type="radio" name="off" checked={all === x} onChange={() => setAll(x)} />
            {t(x ? "rules.mode.allNew" : "rules.mode.some")}
          </label>
        ))}
      </fieldset>
      {all ? (
        <p className="sub">{t("rules.mode.allText", { n: rules.length })}</p>
      ) : (
        <>
          <input
            id="umQ"
            type="search"
            placeholder={t("rules.find")}
            aria-label={t("rules.find")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <div className="um-bar">
            <label className="um-ck">
              <input
                type="checkbox"
                ref={(el) => {
                  if (el) el.indeterminate = !every && found.some((r) => picked.has(r.id));
                }}
                checked={every}
                onChange={(e) =>
                  mark(
                    found.map((r) => r.id),
                    e.target.checked,
                  )
                }
              />
              {t("rules.mode.allFound")}
            </label>
            <span className="sub" role="status">
              {t("rules.mode.counts", { n: picked.size, found: found.length, all: rules.length })}
            </span>
          </div>
          <div className="um-list">
            {(["event", "schedule", "manual"] as const).map((start) => {
              const list = found.filter((r) => r.start === start);
              return (
                list.length > 0 && (
                  <div key={start}>
                    <div className="cbx-g">{t(`rules.group.${start}`)}</div>
                    {list.map((r) => (
                      <label key={r.id} className="um-ck">
                        <input
                          type="checkbox"
                          checked={picked.has(r.id)}
                          onChange={(e) => mark([r.id], e.target.checked)}
                        />
                        <span>
                          <Marked text={r.name} q={q.trim()} />
                        </span>
                      </label>
                    ))}
                  </div>
                )
              );
            })}
            {!found.length && <p className="sub">{t("rules.mode.noneFound")}</p>}
          </div>
        </>
      )}
    </Dialog>
  );
}
