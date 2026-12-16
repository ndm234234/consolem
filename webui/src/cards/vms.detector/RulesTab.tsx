import { useState } from "react";
import type { Rule, Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { askNewRule } from "../../core/nav/newRule";
import { pagePlace } from "../../core/nav/rulesPage";
import { useNamedRules } from "../../core/rules";
import { detRuleLists, type DetRuleLists } from "../../form/detectors/detRule";
import { asEvents, eventsOf } from "../../form/detectors/events";
import { firesOther } from "../../form/detectors/wizard/groups";
import { AddToRule } from "../../form/rules/AddToRule";
import { ruleState } from "../../form/rules/ruleState";
import { asFields } from "../../form/schema";
import { usePlaces } from "../../form/storage/useRulesOf";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Icon } from "../../ui/Icon";
import { Menu } from "../../ui/Menu";
import { DetRuleBlock } from "./DetRule";

const ICONS = { on: "circle-play", logOnly: "eye", off: "circle-pause", error: "triangle-alert" } as const;

/** Правила вкладки «Автоматизация» детектора: своё, с ним и по его виду, правила камеры. */
export function useDetectorRules(
  unit: Unit,
  camera: Unit | null,
): DetRuleLists & { events: ReturnType<typeof eventsOf>; silent: boolean } {
  const { kinds } = useSystem();
  const { data } = useNamedRules();
  const at = usePlaces(camera ?? unit);
  const own = usePlaces(unit);
  const byKind = asEvents(asFields(kinds.get(unit.kind)?.schema));
  // У вида нет своих событий, но он поднимает other: то же считает мастер
  const other = unit.properties["builtin"] !== true && firesOther({ values: unit.properties });
  const events = other ? [{ event: "other", match: {} }] : eventsOf(unit.properties, byKind);
  const lists = detRuleLists(
    data ?? [],
    { uid: unit.uid, kind: kinds.get(unit.kind), places: own },
    camera ? { uid: camera.uid, kind: kinds.get(camera.kind), places: at } : null,
    events,
  );
  return { ...lists, events, silent: !other && silentOf(unit, byKind) };
}

/** Вид аналитики без своих событий (x-events пуст; трекер — и без схемы): вкладке «Автоматизация» нечего настраивать. */
function silentOf(unit: Unit, byKind: ReturnType<typeof asEvents>): boolean {
  const { detectorKind, analyticsKind, builtin } = unit.properties;
  if (builtin === true || detectorKind !== "other" || typeof analyticsKind !== "string") return false;
  const list = byKind[analyticsKind];
  return list ? list.length === 0 : analyticsKind === "tracker";
}

interface Props {
  unit: Unit;
  camera: Unit | null;
  lists: ReturnType<typeof useDetectorRules>;
}
/** Вкладка «Автоматизация» детектора: сверху один список «Правила» с метками и «Новое правило», ниже блок «Правило детектора». */
export function RulesTab({ unit, camera, lists }: Props) {
  const t = useT();
  const { can } = useSystem();
  const go = useNav((s) => s.go);
  const [adding, setAdding] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const { data: rules } = useNamedRules();
  const places = usePlaces(camera ?? unit);
  const { own, det, cam, events } = lists;
  const [first] = events;
  // Нет правил с детектором и по его виду — сразу «Правила камеры «…» (N)», без «Ещё N…»
  const camOnly = !det.length && cam.length > 0;
  const showCam = camOpen || camOnly;
  const row = (rule: Rule, tag: "det" | "kind" | "cam") => {
    const state = ruleState(rule);
    const hint = t(`rec.rules.${state}`);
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
        </button>
        <span className="drl-tag" data-drl-tag={tag} {...(tag === "kind" && { title: t("det.drl.tag.kindTip") })}>
          {tag === "det"
            ? t("det.drl.tag.det")
            : tag === "kind"
              ? t("det.drl.tag.kind", { event: first?.event ?? "" })
              : t("det.drl.tag.cam", { name: camera?.name ?? "" })}
        </span>
      </li>
    );
  };
  // «Создать правило детектора в «Автоматизации»…» — заготовка с этим детектором (match.detector), а не с видом
  const createOwn = () =>
    askNewRule({
      start: "event",
      from: first?.event ?? "motion",
      match: { ...first?.match, detector: unit.uid },
      unit: (camera ?? unit).uid,
    });
  const create = () =>
    askNewRule({
      start: "event",
      from: first?.event ?? "motion",
      ...(first && Object.keys(first.match).length > 0 && { match: first.match }),
      unit: (camera ?? unit).uid,
    });
  const items = [
    ...(can("createRule") ? [{ id: "own", label: t("det.drl.newOwn"), onPick: createOwn }] : []),
    ...(can("putRule") && camera ? [{ id: "add", label: t("det.drl.newAdd"), onPick: () => setAdding(true) }] : []),
  ];
  const newButton = items.length > 0 && (
    <Menu
      look="tree"
      align="end"
      items={items}
      button={
        <Button small>
          {t("det.drl.new")}
          <ButtonChevron />
        </Button>
      }
    />
  );
  const listed = det.length > 0 || cam.length > 0;
  return (
    <section className="dw-sec dw-rules">
      {listed && (
        <div className="drl-list">
          <div className="drl-lh">
            <h4>
              {camOnly
                ? t("det.drl.camList", { name: camera?.name ?? "", n: cam.length })
                : t(own ? "det.drl.listOther" : "det.drl.list", { n: det.length })}
            </h4>
            {newButton}
          </div>
          <ul className="rl-uses drl-rows">
            {det.map((x) => row(x.rule, x.tag))}
            {showCam && cam.map((r) => row(r, "cam"))}
            {cam.length > 0 && !camOnly && (
              <li className="drl-morerow">
                <button type="button" className="lk" aria-expanded={camOpen} onClick={() => setCamOpen(!camOpen)}>
                  {camOpen ? t("det.drl.less") : t("det.drl.more", { n: cam.length })}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
      {camera ? (
        <DetRuleBlock unit={unit} camera={camera} own={own} event={first} handled={det.some((x) => x.rule.enabled)} />
      ) : null}
      {!listed && newButton && <div className="drl-newrow">{newButton}</div>}
      {adding && camera && (
        <AddToRule
          unit={camera}
          rules={rules ?? []}
          places={places}
          events={events}
          onCreate={create}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}
