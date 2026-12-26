import { minutes } from "../../../form/work/launch";
import type { ObjectMode, Rule, RuleContent, RuleRunWork, RuleStep } from "../../../core/api/gen/contract.schemas";
import type { useT } from "../../../core/i18n/I18n";
import type { IconName } from "../../../ui/Icon";
import { systemKey } from "../catalog";
import { bare } from "../changes";
import type { ItemProblems } from "../check/problem";
import { allSteps, branchesOf, isControl, isScenario, isSystemStep, isUnitStep, type ControlStep } from "../model";
import { textOf } from "../rebase";
import {
  asExtendedLoop,
  asExtendedRunWork,
  asParallel,
  asReturnStep,
  externalResumeTarget,
  externalReturnTarget,
  isEndless,
  isJump,
  isLoop,
  isNotChosen,
  isTask,
  OUTCOMES,
  RETURN_START_TARGET,
} from "../work/flow";
import type { RuleWords } from "../words";
import { stepNumber, type Exit, type Item, type Line, type Node } from "./types";

const ACTION_ICONS: Readonly<Record<string, IconName>> = {
  record: "camera",
  replicate: "hard-drive",
  replicateFrom: "hard-drive",
  output: "zap",
  unit: "lock",
  alarm: "siren",
  alarmclose: "shield-check",
  arm: "shield",
  disarm: "shield",
  preset: "move",
  disable: "eye-off",
  enable: "eye",
  wall: "monitor",
  layout: "layout-grid",
  view: "monitor",
  email: "mail",
  push: "bell",
  tg: "message-square",
  sound: "volume-2",
  voice: "volume-2",
  http: "link",
  runrule: "circle-play",
  program: "monitor-play",
  detect: "scan-eye",
  scan: "search",
};
const CONTROL_ICONS: Readonly<Record<ControlStep["control"], IconName>> = {
  wait: "clock",
  waitEvent: "clock",
  after: "clock",
  ask: "message-square",
  escalate: "bell",
  check: "search",
  abort: "x",
  runWork: "puzzle",
  loop: "refresh-cw",
  break: "check",
  continue: "rotate-ccw",
};

export interface SchemeTools {
  t: ReturnType<typeof useT>;
  words: RuleWords;
  /** Расписание условия «Время» — с часами: ««Внерабочее время» (пн–пт 20:00–08:00)» */
  time: (scheduleId: string | undefined) => string;
  /** Просмотр шаблона: без номеров, переходов в список и ошибок незаполненных полей */
  preview?: boolean;
  /** Правило на сервере: чего в нём нет, то «изменено». null — правила на сервере ещё нет */
  was?: RuleContent | null;
  problems?: ItemProblems;
  /** Правила, которые запускают это шагом «Запустить правило» */
  callers?: readonly Rule[];
  /** Режимы, которые выключают именно это правило */
  modes?: readonly ObjectMode[];
  /** Схему правят. condAny — система понимает «любое условие» */
  edit?: { condAny: boolean } | undefined;
}

/** Что изменил черновик. Перестановка — не изменение. */
function marksOf(c: RuleContent, was: RuleContent | null | undefined, changed: string) {
  if (!was) return { item: () => undefined, step: () => undefined, fields: () => undefined };
  const items = new Set<string>([...was.triggers, ...was.conditions].map((x) => textOf(x)));
  const steps = new Set(allSteps(was.steps).map((s) => textOf(bare(s))));
  return {
    item: (x: object) => (items.has(textOf(x)) ? undefined : changed),
    step: (s: RuleStep) => (steps.has(textOf(bare(s))) ? undefined : changed),
    fields: (...names: (keyof RuleContent)[]) =>
      names.some((n) => textOf(c[n]) !== textOf(was[n])) ? changed : undefined,
  };
}

/** Схема хода правила: что запускает → условия → шаги с ветками. Подписи — те же, что у списка. */
export function ruleScheme(c: RuleContent, tools: SchemeTools): Item[] {
  const { t, words, preview = false, problems, callers = [], modes = [], edit } = tools;
  const marks = marksOf(c, tools.was, t("rules.flow.changed"));
  const row = (key: string) => (preview ? undefined : key);
  const trouble = (problem: string | undefined, broken: boolean): { look?: string; lines?: Line[] } =>
    preview
      ? {}
      : { ...((problem || broken) && { look: "bad" }), ...(problem && { lines: [{ text: problem, bad: true }] }) };
  const broken = (x: Parameters<RuleWords["isBroken"]>[0] | null | undefined) => !!x && words.isBroken(x);

  const start = (): Item => {
    const byHand = c.start === "event" && c.runMode === "manual";
    if (c.start === "schedule")
      return {
        icon: "calendar-days",
        text: t("rules.flow.bySchedule", { at: words.runAt(c) }),
        tag: marks.fields("runAt"),
        row: row("start"),
        ...trouble(problems?.start, false),
      };
    // Настраивать у такого запуска нечего: на схеме, которую правят, это просто подпись
    if (isScenario(c))
      return { icon: "circle-play", text: t("rules.start.work"), row: edit ? undefined : row("start") };
    // «Только вручную» события не убирает: их видно и правят и тогда
    if (c.start === "manual" || (byHand && !edit))
      return {
        icon: "circle-play",
        text: t(c.operatorMenu ? "rules.flow.byMenu" : "rules.flow.byButton"),
        tag: marks.fields("runMode", "operatorMenu", "start"),
        row: byHand || edit ? undefined : row("start"),
      };
    const none: Node = { icon: "triangle-alert", text: t("rules.flow.noEvent"), look: "bad", fill: "event" };
    if (!c.triggers.length && !edit) return none;
    const set = c.triggers.map((x, i): Node => ({
      icon: "zap",
      text: words.trigger(x),
      tag: marks.item(x),
      row: row(`when:${i}`),
      ...trouble(problems?.triggers[i], broken(x.target)),
    }));
    const [only] = set;
    if (set.length === 1 && only && !edit) return only;
    return {
      icon: "zap",
      part: "if",
      head: byHand
        ? t("rules.flow.byHandOnly")
        : set.length < 2
          ? t("rules.start.event")
          : c.whenLogic === "any"
            ? t("rules.flow.anyEvent", { n: set.length })
            : t("rules.flow.allEvents", { n: c.windowSec || 30 }),
      set: only ? set : [none],
      tag: marks.fields("whenLogic", "windowSec", "runMode"),
      ...(edit && { row: row("start"), add: "event", ...(only && trouble(problems?.start, false)) }),
    };
  };

  // Режим, который выключает все правила, — свойство режима, а не хода правила: в схему он не идёт
  const conditions = (): Item[] => {
    const skip = t("rules.flow.skipRun");
    const set = c.conditions.flatMap((x, i): Node[] =>
      // Условие режима устарело: список его не показывает
      x.kind === "mode"
        ? []
        : [
            {
              icon: "funnel",
              text: x.kind === "time" ? t("rules.flow.time", { x: tools.time(x.scheduleId) }) : words.condition(x),
              tag: marks.item(x),
              row: row(`cond:${i}`),
              ...trouble(problems?.conditions[i], broken(x.target)),
            },
          ],
    );
    // Условий у сценария не бывает: правят только те, что уже есть
    if (!set.length && !modes.length) return edit && !isScenario(c) ? [{ plus: "cond" }] : [];
    const exits: Exit[] = [
      ...(set.length ? [{ label: t("rules.flow.ifNot"), text: skip }] : []),
      ...(modes.length
        ? [
            {
              label: t("rules.flow.ifMode", { names: modes.map((m) => `«${m.name}»`).join(` ${t("rules.sum.or")} `) }),
              text: skip,
              row: edit && "modes",
            },
          ]
        : []),
    ];
    const [only] = set;
    if (edit)
      return [
        {
          icon: "funnel",
          part: "cond",
          head: t(
            !only
              ? "rules.flow.checkMode"
              : set.length === 1
                ? "rules.cond"
                : c.condLogic === "any"
                  ? "rules.flow.anyCond"
                  : "rules.flow.allCond",
          ),
          set,
          tag: marks.fields("condLogic"),
          exits,
          add: "cond",
          row: !only ? "modes" : set.length > 1 && edit.condAny ? "conds" : undefined,
        },
      ];
    if (!only) return [{ icon: "funnel", text: t("rules.flow.checkMode"), exits }];
    if (set.length === 1) return [{ ...only, exits }];
    return [
      {
        icon: "funnel",
        part: "cond",
        head: t(c.condLogic === "any" ? "rules.flow.anyCond" : "rules.flow.allCond"),
        set,
        tag: marks.fields("condLogic"),
        exits,
      },
    ];
  };

  const taskName = (item: RuleRunWork): string => {
    if (!item.kind) return t("rules.work.notChosen");
    if (typeof words.gone === "function" && words.gone(item.kind)) return t("rules.goneShort");
    if (typeof words.unit === "function") return words.unit(item.kind);
    return words.step(item);
  };

  const stepMetaById = new Map<string, { num: string; label: string }>();
  const indexSteps = (list: readonly RuleStep[], prefix = "") => {
    list.forEach((item, i) => {
      const p = `${prefix}${i}`;
      const n = preview ? "" : stepNumber(p, (b) => t(`rules.branch.letter.${b}`));
      if (isTask(item)) {
        const ext = asExtendedRunWork(item);
        const sid = ext.stepId?.trim();
        if (sid) {
          const title = taskName(item);
          stepMetaById.set(sid, { num: n, label: n ? `${n}. ${title}` : title });
        }
      } else if (isLoop(item)) {
        const extLoop = asExtendedLoop(item);
        const sid = extLoop.stepId?.trim();
        if (sid) {
          const title = t("agt.work.returnLoopLabel", { n: item.maxRounds });
          stepMetaById.set(sid, { num: n, label: n ? `${n}. ${title}` : title });
        }
      }
      const par = asParallel(item);
      if (par) {
        indexSteps(par.steps, `${p}.steps.`);
        return;
      }
      if (isControl(item)) {
        for (const [bKey, bList] of branchesOf(item)) {
          indexSteps(bList, `${p}.${bKey}.`);
        }
      }
    });
  };
  indexSteps(c.steps);

  const step = (s: RuleStep, path: string): Item => {
    const num = preview ? "" : stepNumber(path, (b) => t(`rules.branch.letter.${b}`));
    const isFirstRootStep = path === "0";
    const targetProps = (ownStepId: string | undefined) => {
      if (ownStepId && isFirstRootStep && ownStepId !== RETURN_START_TARGET) {
        return { stepId: ownStepId, extraTargetIds: [RETURN_START_TARGET] as const };
      }
      if (ownStepId) return { stepId: ownStepId };
      if (isFirstRootStep) return { stepId: RETURN_START_TARGET };
      return {};
    };
    const base = {
      path: preview ? undefined : path,
      num,
      tag: marks.step(s),
      row: num ? `then:${num}` : undefined,
    };
    const problem = problems?.steps.get(s);
    if (!isControl(s)) {
      const runs = isSystemStep(s) && systemKey(s) === "rule.runrule" ? s.ruleId : undefined;
      return {
        ...base,
        ...targetProps(undefined),
        icon: ACTION_ICONS[s.action] ?? "play",
        text: words.step(s, { content: c }),
        ...(!preview && runs && words.hasRule(runs) && { runs }),
        ...trouble(problem, isUnitStep(s) && broken(s.target)),
      };
    }
    const parallel = asParallel(s);
    if (parallel) {
      const inner = steps(parallel.steps, `${path}.steps.`);
      return {
        ...base,
        ...targetProps(undefined),
        icon: "network",
        ...trouble(problem, false),
        head: words.step(s),
        into: edit && `${path}.steps.`,
        list:
          inner.length || edit
            ? inner
            : [{ icon: "triangle-alert", text: problem ?? t("rules.work.empty"), look: "bad" }],
      };
    }
    const ret = asReturnStep(s);
    if (ret) {
      const targetId = ret.targetStep.trim();
      const isStart = targetId === RETURN_START_TARGET;
      const targetMeta = !isStart && targetId ? stepMetaById.get(targetId) : undefined;
      const targetLabel = isStart ? t("agt.work.returnStartLabel") : (targetMeta?.label ?? targetId);
      const tr = trouble(problem, false);
      const lines: Line[] = targetLabel ? [{ text: targetLabel }, ...(tr.lines ?? [])] : (tr.lines ?? []);
      return {
        ...base,
        ...targetProps(undefined),
        ...(targetId && { resumeTo: targetId, resumeLabel: targetLabel, linkKind: "return" as const }),
        icon: "undo-2",
        text: t("agt.work.schemeReturn"),
        exits: [
          {
            label: t("agt.work.schemeMaxReturns", { n: ret.maxReturns ?? 3 }),
            ...(ret.onMaxReturns ? exitOf(ret.onMaxReturns, `${path}.onMaxReturns.`) : { text: t("rules.work.fail") }),
            row: edit && isScenario(c) ? path : undefined,
          },
        ],
        ...tr,
        ...(!tr.look && { look: "return" }),
        ...(lines.length > 0 && { lines }),
      };
    }
    const icon = CONTROL_ICONS[s.control];
    if (s.control === "abort" || s.control === "break" || s.control === "continue")
      return { icon, jump: words.step(s), num, tag: base.tag, path: base.path };
    if (s.control === "escalate") {
      const stop = t("rules.flow.stopEscalation");
      const { look, lines = [] } = trouble(problem, false);
      const levels = s.levels.map((l, i): Node => ({
        icon: "user",
        text: t("rules.flow.level", { n: i + 1, role: words.role(l.roleId), via: t(`rules.via.${l.via}`) }),
        lines: [
          ...(i < s.levels.length - 1 ? [{ text: t("rules.flow.levelWait", { n: l.waitMin }) }] : []),
          ...(i === 0 ? lines : []),
        ],
      }));
      return {
        ...base,
        ...targetProps(undefined),
        icon,
        look,
        head: t("rules.ctl.escalate"),
        list: levels.length ? levels : [{ icon: "triangle-alert", text: problem ?? "", look: "bad" }],
        foot: [
          { label: t("rules.flow.ifAck"), text: stop },
          ...(s.stop === "reset" ? [{ label: t("rules.flow.ifReset"), text: stop }] : []),
        ],
      };
    }
    if (isLoop(s)) {
      const inner = steps(s.steps, `${path}.steps.`);
      const out = s.onExhausted;
      const loopStepId = asExtendedLoop(s).stepId?.trim() || undefined;
      return {
        ...base,
        ...targetProps(loopStepId),
        icon,
        ...trouble(problem, false),
        head: words.step(s),
        into: edit && `${path}.steps.`,
        note: edit && isEndless(s) ? `${t("rules.work.endless")} ${t("rules.flow.endlessFix")}` : undefined,
        list:
          inner.length || edit
            ? inner
            : [{ icon: "triangle-alert", text: problem ?? t("rules.work.empty"), look: "bad" }],
        foot: [
          {
            label: words.branchName(s, "onExhausted"),
            ...(out ? exitOf(out, `${path}.onExhausted.`) : { text: t("rules.work.fail") }),
            row: edit && path,
          },
        ],
      };
    }
    const target = s.control === "check" ? words.target(s.target, words.checkKinds(s.what)) : "";
    // Исходы задания — в том же порядке, что в списке
    const branches = isTask(s) ? OUTCOMES.flatMap((o) => branchesOf(s).filter(([key]) => key === o)) : branchesOf(s);
    const silent = s.control === "ask" ? s.default : undefined;
    const extTask = isTask(s) ? asExtendedRunWork(s) : undefined;
    const stepId = extTask?.stepId?.trim() || undefined;
    const returnTo = isTask(s) ? externalReturnTarget(s) : undefined;
    const resumeTo = !returnTo && isTask(s) ? externalResumeTarget(s) : undefined;
    const linkTo = returnTo ?? resumeTo;
    const linkKind = returnTo ? ("return" as const) : resumeTo ? ("resume" as const) : undefined;
    const linkTarget = linkTo ? stepMetaById.get(linkTo) : undefined;
    const linkLabel = linkTarget?.label ?? linkTo;
    const tr = trouble(
      problem,
      (s.control === "check" && broken(s.target)) || (s.control === "waitEvent" && broken(s.event.target)),
    );
    const linkLines: Line[] = linkTo && linkLabel ? [{ text: linkLabel }, ...(tr.lines ?? [])] : (tr.lines ?? []);
    return {
      ...base,
      ...targetProps(stepId),
      ...(linkTo && { resumeTo: linkTo, resumeLabel: linkLabel, linkKind }),
      icon: returnTo ? "undo-2" : resumeTo ? "rotate-ccw" : icon,
      text: returnTo
        ? t("agt.work.schemeReturn")
        : resumeTo
          ? t("agt.work.schemeResume")
          : [isTask(s) ? taskName(s) : words.step(s), target].filter(Boolean).join(" · "),
      exits: [
        ...branches.map(([key, list]) => {
          const baseLabel = words.branchName(s, key);
          const taskUnit = isTask(s) ? words.units.get(s.kind) : undefined;
          const taskUnitTimeout = taskUnit?.properties?.["timeoutSec"];
          const stagSec =
            key === "stagnation" && isTask(s)
              ? typeof s.timeoutSec === "number" && s.timeoutSec > 0
                ? s.timeoutSec
                : typeof taskUnitTimeout === "number" && taskUnitTimeout > 0
                  ? taskUnitTimeout
                  : null
              : null;
          const label =
            stagSec !== null ? t("agt.work.schemeStagnationMin", { label: baseLabel, n: minutes(stagSec) }) : baseLabel;
          return {
            label: key === silent ? t("rules.flow.orSilent", { label }) : label,
            ...exitOf(list, `${path}.${key}.`),
            // Исход задания выбирают в его окне
            row: edit && isScenario(c) && isTask(s) ? path : undefined,
          };
        }),
        ...(returnTo && extTask
          ? [
              {
                label: t("agt.work.schemeMaxReturns", { n: extTask.maxReturns ?? 3 }),
                ...(extTask.onMaxReturns
                  ? exitOf(extTask.onMaxReturns, `${path}.onMaxReturns.`)
                  : { text: t("rules.work.fail") }),
                row: edit && isScenario(c) ? path : undefined,
              },
            ]
          : []),
      ],
      ...tr,
      ...(linkKind && !tr.look && { look: linkKind }),
      ...(linkLines.length > 0 && { lines: linkLines }),
    };
  };
  /** Что в ветке. «Не выбрано» на схеме, которую правят, — пустое место для пункта, а не пункт */
  const exitOf = (list: readonly RuleStep[], into: string): Omit<Exit, "label"> => {
    const [only] = list;
    if (edit && only && list.length === 1 && isNotChosen(only))
      return { text: problems?.steps.get(only) ?? t("rules.work.notChosen"), bad: true, into };
    return {
      text: t(isScenario(c) ? "rules.work.go" : "rules.doNothing"),
      list: steps(list, into),
      into: edit && into,
    };
  };
  const steps = (list: readonly RuleStep[], prefix = ""): Item[] => {
    const end = list.findIndex((s) => isControl(s) && s.control === "abort");
    return list.map((s, i) => {
      const x = step(s, `${prefix}${i}`);
      // Переход, один в исходе, в списке — выбор в строке исхода: номера у него нет
      if ("jump" in x && isJump(s) && list.length === 1 && !prefix.endsWith(".steps.")) return { ...x, num: "" };
      if (end < 0 || i <= end || "plus" in x) return x;
      const tag = t("rules.flow.never");
      return "jump" in x ? { ...x, tag } : { ...x, tag, look: [x.look, "off"].filter(Boolean).join(" ") };
    });
  };

  const first = start();
  const all = steps(c.steps);
  const none: Node = { icon: "triangle-alert", text: t("rules.flow.noStep"), look: "bad", fill: "step" };
  // Действия правила — в рамке «То», как события и условия. У сценария рамок нет: он весь из пунктов
  const then = (): Item[] => {
    if (!edit || isScenario(c)) return all.length ? all : [{ ...none, into: "" }];
    const head = { icon: "play", part: "then", head: t("rules.then") } as const;
    return [all.length ? { ...head, list: all, into: "" } : { ...head, set: [none], add: "step" }];
  };
  const by = callers.map((r) => `«${r.name}»`).join(", ");
  return [
    by && "icon" in first && !("jump" in first)
      ? { ...first, exits: [{ label: t("rules.flow.orRule"), text: by }] }
      : first,
    ...conditions(),
    ...then(),
  ];
}
