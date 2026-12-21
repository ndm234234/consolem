import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Rule, Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { askNewRule } from "../../core/nav/newRule";
import { pagePlace } from "../../core/nav/rulesPage";
import { useNamedRules } from "../../core/rules";
import { relayAction } from "../../core/units/acsRelay";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/toasts";
import { flatSteps } from "../storage/rules";
import { usePlaces } from "../storage/useRulesOf";
import { AddToRule } from "./AddToRule";
import { ruleState } from "./ruleState";
import { usesOf } from "./uses";
import { useUseText } from "./useUseText";

const ICONS = { on: "circle-play", logOnly: "eye", off: "circle-pause", error: "triangle-alert" } as const;

/** Удалённые объекты, которые правило ещё называет. */
const goneIn = (rule: Rule) => [
  ...new Set(
    [...rule.triggers, ...rule.conditions, ...flatSteps(rule.steps)].flatMap((x) =>
      "target" in x ? (x.target?.gone ?? []) : [],
    ),
  ),
];

/** «Правила автоматизации»: где участвует объект. Без них о правиле узнают, только когда оно сработает. */
export function RulesCard({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { can, kinds, apps } = system;
  const go = useNav((s) => s.go);
  const client = useQueryClient();
  const problemText = useProblemText();
  const [adding, setAdding] = useState(false);
  const { data } = useNamedRules();
  const places = usePlaces(unit);
  const kind = kinds.get(unit.kind);
  const list = (kind ? (data ?? []) : [])
    .map((rule) => ({ rule, uses: kind ? usesOf(rule, kind, unit.uid, places) : [] }))
    .filter(({ uses }) => uses.length > 0);
  const words = useUseText(
    unit,
    list.map(({ rule }) => rule),
  );
  if (!data || !kind || !apps.some((a) => a.id === "rules")) return null;
  const camera = isOf(system, unit.kind, "vms.camera/1");
  // Камера запускает правило движением, вход — сигналом, выход правило включает; реле СКУД получает её команду
  const output = !camera && kind.actions?.some((a) => a.id === "output");
  const start = (from: string) => askNewRule({ start: "event", from, unit: unit.uid });
  const create = () =>
    output
      ? void relayAction(client, kinds, unit).then(start, (e: unknown) => toast(problemText(e)))
      : start(camera ? "motion" : "io.input");
  return (
    <Card title={t("cam.rules", { n: list.length })}>
      {list.length ? (
        <ul className="rl-uses">
          {list.map(({ rule, uses }) => {
            const state = ruleState(rule);
            const gone = goneIn(rule);
            const hint =
              state === "error" && gone.length
                ? t("cam.rules.gone", { n: gone.length, names: gone.join("», «") })
                : t(`rec.rules.${state}`);
            return (
              <li key={rule.id}>
                <span className="rl-ic" role="img" aria-label={hint} title={hint}>
                  <Icon name={ICONS[state]} />
                </span>{" "}
                <button
                  type="button"
                  className="lk"
                  onClick={() => go(pagePlace({ type: "rule", id: rule.id }), { link: true })}
                >
                  {rule.name}
                </button>{" "}
                — <small>{uses.map((u) => words(u, rule)).join("; ")}</small>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="sub">{t("det.rules.none")}</p>
      )}
      {camera ? (
        <div className="ra-acts">
          {can("createRule") && (
            <Button small onClick={create}>
              <Icon name="plus" />
              {t("cam.rules.create")}
            </Button>
          )}
          {can("putRule") && (
            <Button small onClick={() => setAdding(true)}>
              {t("cam.rules.add")}
            </Button>
          )}
        </div>
      ) : (
        !list.length &&
        can("createRule") && (
          <button type="button" className="lk lk-act" onClick={create}>
            {t(output ? "cam.rules.withRelay" : "cam.rules.byEvent")}
          </button>
        )
      )}
      {adding && (
        <AddToRule unit={unit} rules={data} places={places} onCreate={create} onClose={() => setAdding(false)} />
      )}
    </Card>
  );
}
