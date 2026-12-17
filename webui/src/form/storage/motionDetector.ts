import type { Unit } from "../../core/api/gen/contract.schemas";
import type { Draft } from "../../core/draft/draft";
import { drafts, type DraftStep } from "../../core/draft/drafts";
import { hasAbility, isOf } from "../../core/kinds/abilities";
import type { ProfileCard } from "../../core/kinds/card";
import type { System } from "../../core/kinds/system";
import { childrenQuery } from "../../core/units/queries";
import { asFields } from "../schema";
import { draftValues } from "../useUnitSchema";
import { dropMadeRules, canMotionRule, hasMotionRule, MOTION_RULE, motionRuleStep, ownerLogin } from "./motionRule";
import { rowsOf, type Props } from "./recording";

interface DetectorOption {
  kind: string;
  name: string;
  template: string;
  sensitivityMin?: number;
}
const SENSITIVITY = 12;

/** Детекторы, по которым камера пишет «По движению». */
export function motionDetectors(props: Props, children: readonly Unit[]): Unit[] {
  const only = props["recordDetectorIds"];
  return children.filter((d) =>
    Array.isArray(only) ? only.includes(d.uid) : d.properties["detectorKind"] === "motion",
  );
}

const motionKind = (system: System) =>
  [...system.kinds.values()].find(
    (k) =>
      isOf(system, k.kind, "vms.detector/1") &&
      // Без функции «Настройка детекторов» человек детектор не создаёт
      hasAbility(system, k.kind, "create") &&
      asFields(k.schema).properties?.["detectorKind"]?.enum?.includes("motion"),
  );

/** Новый детектор движения: в самой камере, если она умеет, иначе на сервере. */
export function newMotionDetector(system: System, camera: Unit, name: string) {
  const kind = motionKind(system)?.kind;
  if (kind === undefined) return null;
  const options = (camera.properties["detectorOptions"] ?? []) as DetectorOption[];
  const own = options.find((o) => o.kind === "motion");
  const sensitivity = own ? own.sensitivityMin : SENSITIVITY;
  return {
    kind,
    parentId: camera.uid,
    name: own?.name ?? name,
    properties: {
      detectorKind: "motion",
      ...(own && { builtin: true, template: own.template }),
      ...(sensitivity !== undefined && { sensitivity }),
    },
  };
}

/** Правка включает запись «По движению» там, где её не было. */
export function startsMotion(draft: Draft | undefined): boolean {
  if (!draft) return false;
  const { base } = draft;
  const was = rowsOf(base.properties, base);
  return rowsOf(draftValues(base, draft), base).some(
    (r) =>
      !r.readOnly &&
      r.recordMode === "motion" &&
      !was.some((x) => x.archiveId === r.archiveId && x.recordMode === "motion"),
  );
}

/** Детектор, который план заведёт камере: без него запись «По движению» не начнётся. */
export function plannedDetector(system: System, draft: Draft | undefined, children: readonly Unit[], name: string) {
  if (!draft || !startsMotion(draft) || !system.can("createOperation") || !system.can("createUnits")) return null;
  const props = draftValues(draft.base, draft);
  return Array.isArray(props["recordDetectorIds"]) || motionDetectors(props, children).length
    ? null
    : newMotionDetector(system, draft.base, name);
}

/**
 * План камеры: детектор движения — шагом. Правило записи заводит сервер (autoRules), а без этой возможности — консоль
 * строкой «Добавить: правило», как старая (camRecRuleEnsure): если камеру по движению ещё не пишет ни одно правило.
 */
export const motionSteps: NonNullable<ProfileCard["planSteps"]> = async (draft, system, client, t) => {
  if (!startsMotion(draft)) return { steps: [] };
  const { uid } = draft.base;
  const children = await client.query({ ...childrenQuery(uid), staleTime: "static" });
  const made = plannedDetector(system, draft, children, t("rec.motion.detector"));
  const detector: DraftStep[] = made
    ? [
        {
          owner: uid,
          op: "recDetector",
          step: -1,
          item: { uid, createUnit: made },
          label: t("rec.motion.addDetector", { name: made.name }),
          result: t("plan.willAdd"),
        },
      ]
    : [];
  if (system.feature("autoRules")) return { note: "plan.autoRule", steps: detector };
  const drafted = (drafts.getState().steps[uid] ?? []).some((s) => s.op === MOTION_RULE);
  if (drafted || !canMotionRule(system) || (await hasMotionRule(client, draft.base))) return { steps: detector };
  const step = motionRuleStep(system, client, t, draft.base, await ownerLogin(client));
  // Правило — к режиму этой правки: правка не прошла, а шаг createRule — да, правило консоль удаляет
  const rule =
    step.item.createRule && system.can("getRule") && system.can("deleteObjects")
      ? { ...step, ifEditFails: dropMadeRules(client, t) }
      : step;
  return { ...(rule.late && { note: "plan.ruleAfter" }), steps: [...detector, rule] };
};
