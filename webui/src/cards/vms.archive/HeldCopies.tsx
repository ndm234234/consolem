import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { nav, useNav } from "../../core/nav/nav";
import { intervalSec, useSpan } from "../../form/rules/interval";
import { archiveSpec } from "../../form/storage/archive";
import { pullRule, rulePlace } from "../../form/storage/rulePlace";
import { heldCopy } from "../../form/storage/rules";
import { useDuration } from "../../form/storage/useDuration";
import { useRules } from "../../form/storage/useRulesOf";
import { useNames } from "../../form/RefField";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";

/** Правила, которые копируют удержанные записи этого хранилища в другое. */
export function HeldCopies({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const duration = useDuration();
  const span = useSpan();
  const go = useNav((s) => s.go);
  const spec = archiveSpec(system, unit.kind);
  const rules = useRules().flatMap((rule) => {
    const copy = heldCopy(rule, unit.uid);
    return copy ? [{ rule, ...copy }] : [];
  });
  const names = useNames(rules.flatMap((r) => r.to ?? []));
  if (!spec.replicaSource || spec.serverWide) return null;
  return (
    <section className="card">
      <div className="ch">{t("arc.held")}</div>
      <div className="cb">
        <p className="sub hc-lead">{t("arc.held.lead")}</p>
        {rules.length ? (
          <div className="hc-list">
            {rules.map(({ rule, to, depthSec }) => {
              const every = rule.start === "schedule" ? intervalSec(rule.runAt) : undefined;
              const open = () => go(rulePlace(rule.id), { link: true });
              return (
                <div
                  key={rule.id}
                  className="it hc-row"
                  role="link"
                  tabIndex={0}
                  onClick={open}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") open();
                  }}
                >
                  <span>
                    <Icon name="zap" />
                  </span>
                  <span>
                    {rule.name}
                    <small>
                      {[
                        t("arc.held.to", { name: to ? (names.get(to) ?? "—") : t("arc.held.noTarget") }),
                        every ? t("arc.held.everySpan", { every: span(every) }) : t("arc.held.notScheduled"),
                        depthSec ? t("arc.held.depth", { time: duration(depthSec) }) : t("arc.held.depthPeriod"),
                      ].join(" · ")}
                    </small>
                  </span>
                  <span className="tag">{t(rule.enabled ? "arc.held.on" : "arc.held.off")}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="sub">{t("arc.held.none")}</p>
        )}
        {system.can("createRule") && (
          <>
            <p className="sub">{t("arc.held.all")}</p>
            <div className="ca-foot hc-foot">
              <Button small onClick={() => pullRule("rheld", [unit.uid], "rules.seed.source", nav.getState().place)}>
                <Icon name="plus" />
                {t("arc.held.new")}
              </Button>
              <Button small onClick={() => pullRule("rarch", [unit.uid], "rules.seed.source", nav.getState().place)}>
                <Icon name="plus" />
                {t("arc.held.newAll")}
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
