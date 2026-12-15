import type { Rule, RuleAction, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { allSteps, hasBranches, isControl, type ControlStep } from "../model";
import { useProto, type DataState } from "./names";

// ── ЗАГЛУШКА данных. Сверено с контрактом 0.85.0: сценарий — core.task/1 и правило start: work, задание — core.step/1,
//    запуск — core.work/1, пункты — runWork, loop, continue, break, abort и действия правил ──

export const OUTCOMES = ["ok", "rejected", "stagnation", "failed"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_TEXT: Record<Outcome, string> = {
  ok: "успех",
  rejected: "отклонено",
  stagnation: "нет прогресса",
  failed: "сбой",
};
/** Что задают при запуске: у сценария — при его запуске, у задания — в пункте, который его запускает */
export interface Input {
  name: string;
  type: "строка" | "целое" | "число" | "да/нет" | "список" | "несколько строк";
  required: boolean;
  /** Значения списка */
  options?: readonly string[];
}
/** С чем запускают: значения полей и своё время ожидания */
export interface Call {
  params?: Readonly<Record<string, string>>;
  timeoutMin?: number;
}
export interface RunItem extends Call {
  c: "run";
  part: string;
  on?: Partial<Record<Outcome, Item[]>>;
}
export interface LoopItem {
  c: "loop";
  max: number;
  items: Item[];
  /** Раунды кончились. Нет поля — сценарий заканчивается со сбоем, пустой список — идёт дальше */
  out?: Item[];
}
/** Действие правила в ходе сценария: те же команды и те же поля. Веток по исходу у действия нет */
export interface ActItem {
  c: "act";
  step: RuleAction;
}
/** Ход выполнения, как в правиле: ждать, спросить, проверить… Ветки — пункты сценария, у самого шага они пустые */
export interface CtlItem {
  c: "ctl";
  step: ControlStep;
  yes?: Item[];
  no?: Item[];
}
export type Jump = "continue" | "break" | "abort";
type JumpItem = { c: Jump };
/** Вложенность у сценария (контракт 0.85.0, набор agents), когда система её не назвала. У правил предел прежний */
export const SCENARIO_DEPTH = 5;
/** Ветка, в которой ещё не выбрали, что выполнить: пустой список значит «продолжить», а это — «не готово» */
export const TODO = { c: "todo" } as const;
export type Item = RunItem | ActItem | CtlItem | LoopItem | JumpItem | typeof TODO;
export const isJump = (x: Item): x is JumpItem => x.c === "continue" || x.c === "break" || x.c === "abort";

export interface Scenario {
  id: string;
  /** Код, который задали новому сценарию; у остальных код — id */
  code?: string;
  name: string;
  about: string;
  enabled: boolean;
  stops: "none" | "start" | "end" | "both";
  maxTimeMin: number;
  maxTokensK: number;
  /** Что задают при запуске */
  inputs: Input[];
  items: Item[];
}
export interface Part {
  id: string;
  /** Код, который задали новому заданию; у остальных код — id */
  code?: string;
  name: string;
  about: string;
  pack: string;
  version: string;
  sha: string;
  command: string;
  inputs: readonly Input[];
  place: string;
  /** Только у одноразовой ВМ */
  vmClass: string;
  vmNodes: number;
  /** Одно имя — одна работа за раз на всей системе */
  lock: string;
  memoryGiB: number;
  contextPct: number;
  timeoutMin: number;
  attempts: number;
  parallel: number;
  model: {
    main: string;
    spare: string;
    /** Квоты кончились у основной и у резервной */
    onQuota: "wait" | "fail";
    /** Не брать поставщика, чья модель писала код */
    notAuthor: boolean;
    turns: number;
    tokensK: number;
  } | null;
  outcomes: readonly Outcome[];
}
export const VM = "Одноразовая ВМ без сети";
export const PLACES = ["Узел управления", "Постоянный стенд", VM];
export const VM_CLASSES = [
  { name: "Малая: 2 ядра, 4 ГиБ", max: 8 },
  { name: "Средняя: 4 ядра, 16 ГиБ", max: 4 },
  { name: "Большая: 8 ядер, 32 ГиБ", max: 2 },
];
const ALL = OUTCOMES;
const part = (id: string, name: string, about: string, command: string, more: Partial<Part> = {}): Part => ({
  id,
  name,
  about,
  command,
  pack: "agt-code-tools",
  version: "0.1.0",
  sha: "9f2c41d07ab3",
  inputs: [],
  place: "Узел управления",
  vmClass: "Малая: 2 ядра, 4 ГиБ",
  vmNodes: 1,
  lock: "",
  memoryGiB: 2,
  contextPct: 70,
  timeoutMin: 30,
  attempts: 2,
  parallel: 4,
  model: null,
  outcomes: ["ok", "failed"],
  ...more,
});
const llm = (main: string, spare: string, turns = 25, tokensK = 400): Part["model"] => ({
  main,
  spare,
  onQuota: "wait",
  notAuthor: false,
  turns,
  tokensK,
});
const field = (name: string, required = false): Input => ({ name, type: "строка", required });
const list = (name: string, options: readonly string[]): Input => ({ name, type: "список", required: false, options });
const PARTS: Part[] = [
  part("agt.author", "Автор кода", "Пишет код по спецификации и замечаниям прошлого раунда", "writer", {
    model: llm("Codex, большая", "Agy, большая", 40, 800),
    timeoutMin: 90,
    inputs: [field("Указания автору")],
  }),
  part("agt.build-test", "Сборка и тесты", "Собирает проект и запускает тесты", "build-test", {
    place: "Постоянный стенд",
    outcomes: ["ok", "rejected", "failed"],
    inputs: [list("Набор тестов", ["Все", "Только затронутые"])],
    timeoutMin: 45,
  }),
  part("agt.judge-modular", "Проверка судьёй", "Сверяет код со спецификацией и даёт замечания", "judge", {
    model: llm("Agy, большая", "Codex, большая"),
    outcomes: ALL,
    inputs: [list("Строгость", ["Обычная", "Высокая"]), field("Что проверить особо")],
  }),
  part("agt.architect-triage", "Разбор архитектором", "Решает, что делать, когда раунды не дают результата", "triage", {
    model: llm("Codex, большая", ""),
    outcomes: ["ok", "rejected", "failed"],
  }),
  part("agt.merge", "Слияние и публикация", "Сливает ветку в основную и публикует пакет", "merge", {
    parallel: 1,
    lock: "main-publication",
    inputs: [field("Целевая ветка")],
  }),
  part("agt.spec-author", "Автор спецификации", "Готовит изменение спецификации", "spec-writer", {
    model: llm("Codex, большая", "Agy, большая"),
  }),
  part("agt.spec-judge", "Проверка спецификации", "Ищет противоречия и пропуски", "spec-judge", {
    model: llm("Agy, большая", ""),
    outcomes: ["ok", "rejected", "failed"],
  }),
  part("agt.tool-fix", "Правка инструмента", "Исправляет инструмент по описанию ошибки", "tool-fix", {
    model: llm("Codex, малая", "Codex, большая"),
    pack: "agt-tools",
    version: "0.3.2",
    sha: "41be77c0e95d",
  }),
  part("agt.tool-test", "Проверка инструмента", "Запускает инструмент на образцах", "tool-test", {
    pack: "agt-tools",
    version: "0.3.2",
    sha: "41be77c0e95d",
    place: "Одноразовая ВМ без сети",
    outcomes: ["ok", "rejected", "failed"],
  }),
  part("agt.gather", "Сбор источников", "Ищет источники и выписывает утверждения", "gather", {
    model: llm("Agy, малая", "Agy, большая"),
    pack: "agt-research",
    version: "0.2.0",
    sha: "c07d15e3a8f6",
  }),
  part("agt.critic", "Проверка утверждений", "Открывает источники и опровергает утверждения", "critic", {
    model: llm("Codex, большая", ""),
    pack: "agt-research",
    version: "0.2.0",
    sha: "c07d15e3a8f6",
  }),
  part("agt.report", "Отчёт", "Собирает отчёт из проверенных утверждений", "report", {
    model: llm("Agy, большая", ""),
    pack: "agt-research",
    version: "0.2.0",
    sha: "c07d15e3a8f6",
  }),
  part("agt.lint", "Проверка стиля", "Проверяет оформление кода", "lint", { timeoutMin: 5 }),
  part("agt.security", "Проверка безопасности", "Ищет уязвимости в зависимостях", "security", {
    outcomes: ["ok", "rejected", "failed"],
  }),
];
const run = (id: string, on?: RunItem["on"]): RunItem => ({ c: "run", part: id, ...(on && { on }) });
const SCENARIOS: Scenario[] = [
  {
    id: "agt.codegen",
    name: "Код по спецификации",
    about: "Пишет код, проверяет его и доводит до приёмки",
    enabled: true,
    stops: "end",
    maxTimeMin: 600,
    maxTokensK: 6000,
    inputs: [
      { name: "Спецификация", type: "строка", required: true },
      { name: "Ветка", type: "строка", required: true },
      list("Строгость проверки", ["Обычная", "Высокая"]),
    ],
    items: [
      {
        c: "loop",
        max: 5,
        items: [
          run("agt.author"),
          run("agt.build-test", { rejected: [{ c: "continue" }] }),
          run("agt.judge-modular", {
            ok: [{ c: "break" }],
            rejected: [{ c: "continue" }],
            stagnation: [run("agt.architect-triage", { ok: [{ c: "continue" }] })],
          }),
        ],
        out: [run("agt.architect-triage", { ok: [{ c: "abort" }] })],
      },
      run("agt.merge"),
      {
        c: "act",
        step: {
          source: "ntf",
          action: "email",
          to: "dev@example.com",
          subject: "Код по спецификации готов",
          body: "",
          attach: "none",
        },
      },
    ],
  },
  {
    id: "agt.spec-change",
    name: "Изменение спецификации",
    about: "Готовит правку спецификации и проверяет её",
    enabled: true,
    stops: "both",
    maxTimeMin: 240,
    maxTokensK: 2000,
    inputs: [{ name: "Что изменить", type: "строка", required: true }],
    items: [
      {
        c: "loop",
        max: 3,
        items: [run("agt.spec-author"), run("agt.spec-judge", { ok: [{ c: "break" }], rejected: [{ c: "continue" }] })],
      },
      run("agt.merge"),
    ],
  },
  {
    id: "agt.direct-tool",
    name: "Правка инструмента",
    about: "Исправляет инструмент и проверяет его на образцах",
    enabled: false,
    stops: "none",
    maxTimeMin: 120,
    maxTokensK: 900,
    inputs: [{ name: "Описание ошибки", type: "строка", required: true }],
    items: [
      run("agt.tool-fix"),
      run("agt.tool-test", { rejected: [run("agt.architect-triage")] }),
      {
        c: "ctl",
        step: {
          control: "ask",
          text: "Опубликовать правку инструмента?",
          roleId: "80000001-0000-4000-8000-000000000000",
          sec: 3600,
          default: "no",
          yes: [],
          no: [],
        },
        yes: [run("agt.merge")],
        no: [{ c: "abort" }],
      },
    ],
  },
  {
    id: "agt.research",
    name: "Исследование",
    about: "Собирает источники, проверяет их и пишет отчёт",
    enabled: true,
    stops: "none",
    maxTimeMin: 180,
    maxTokensK: 1500,
    inputs: [{ name: "Вопрос", type: "строка", required: true }],
    items: [run("agt.gather"), run("agt.critic"), run("agt.report")],
  },
];

// ── Запуски ──
export type LineState = Outcome | "now" | "cancelled";
export type Trace =
  { part: string; state: LineState; time: string; note?: string; sub?: Trace[] } | { max: number; rounds: Trace[][] };
export interface WorkRun {
  id: string;
  scenario: string;
  subject: string;
  at: string;
  time: string;
  /** wait — ждёт: сценарий выключен */
  state: "wait" | "now" | "ok" | "failed" | "cancelled";
  trace: Trace[];
}
const RUNS: WorkRun[] = [
  {
    id: "w-1038",
    scenario: "agt.direct-tool",
    subject: "Сборка не видит новый шрифт",
    at: "сегодня, 08:15",
    time: "",
    state: "wait",
    trace: [],
  },
  {
    id: "w-1042",
    scenario: "agt.codegen",
    subject: "Экспорт журнала в CSV",
    at: "сегодня, 09:12",
    time: "1 ч 24 мин",
    state: "now",
    trace: [
      {
        max: 5,
        rounds: [
          [
            { part: "agt.author", state: "ok", time: "31 мин" },
            { part: "agt.build-test", state: "rejected", time: "6 мин", note: "Не прошли тесты: 3 из 214" },
          ],
          [
            { part: "agt.author", state: "ok", time: "22 мин" },
            { part: "agt.build-test", state: "ok", time: "7 мин" },
            { part: "agt.judge-modular", state: "rejected", time: "9 мин", note: "Нет проверки пустого журнала" },
          ],
          [
            { part: "agt.author", state: "ok", time: "5 мин" },
            { part: "agt.build-test", state: "now", time: "4 мин" },
          ],
        ],
      },
    ],
  },
  {
    id: "w-1039",
    scenario: "agt.codegen",
    subject: "Фильтр по серверу в списке камер",
    at: "сегодня, 08:40",
    time: "1 ч 56 мин",
    state: "now",
    trace: [
      {
        max: 5,
        rounds: [
          [
            { part: "agt.author", state: "ok", time: "44 мин" },
            { part: "agt.build-test", state: "ok", time: "8 мин" },
            {
              part: "agt.judge-modular",
              state: "stagnation",
              time: "12 мин",
              note: "Замечание повторяется",
              sub: [{ part: "agt.architect-triage", state: "now", time: "3 мин" }],
            },
          ],
        ],
      },
    ],
  },
  {
    id: "w-1031",
    scenario: "agt.codegen",
    subject: "Подпись файлов выгрузки",
    at: "вчера, 17:05",
    time: "2 ч 10 мин",
    state: "ok",
    trace: [
      {
        max: 5,
        rounds: [
          [
            { part: "agt.author", state: "ok", time: "50 мин" },
            { part: "agt.build-test", state: "ok", time: "7 мин" },
            { part: "agt.judge-modular", state: "rejected", time: "11 мин", note: "Ключ пишется в журнал" },
          ],
          [
            { part: "agt.author", state: "ok", time: "38 мин" },
            { part: "agt.build-test", state: "ok", time: "7 мин" },
            { part: "agt.judge-modular", state: "ok", time: "10 мин" },
          ],
        ],
      },
      { part: "agt.merge", state: "ok", time: "2 мин" },
    ],
  },
  {
    id: "w-1024",
    scenario: "agt.codegen",
    subject: "Перенос архива между томами",
    at: "вчера, 11:30",
    time: "58 мин",
    state: "failed",
    trace: [
      {
        max: 5,
        rounds: [
          [
            { part: "agt.author", state: "ok", time: "52 мин" },
            { part: "agt.build-test", state: "failed", time: "6 мин", note: "Стенд не ответил за 5 минут" },
          ],
        ],
      },
    ],
  },
  {
    id: "w-1019",
    scenario: "agt.codegen",
    subject: "Новый вид отчёта",
    at: "13 декабря, 15:22",
    time: "12 мин",
    state: "cancelled",
    trace: [{ max: 5, rounds: [[{ part: "agt.author", state: "cancelled", time: "12 мин", note: "Отменил admin" }]] }],
  },
  {
    id: "w-1040",
    scenario: "agt.research",
    subject: "Форматы карт глубины",
    at: "сегодня, 09:01",
    time: "35 мин",
    state: "now",
    trace: [
      { part: "agt.gather", state: "ok", time: "21 мин" },
      { part: "agt.critic", state: "now", time: "14 мин" },
    ],
  },
];

// ── Наборы состояний ──
const LONG = " с проверкой совместимости прежних версий пакета и публикацией во внутренний каталог";
function partsOf(state: DataState): Part[] {
  if (state === "empty") return [];
  if (state === "long") return PARTS.map((p, i) => (i % 3 ? p : { ...p, name: p.name + LONG }));
  if (state !== "many") return PARTS;
  const more = Array.from({ length: 86 }, (_, i) =>
    part(`agt.extra-${i + 1}`, `Проверка набора ${i + 1}`, "Учебная строка", `check-${i + 1}`),
  );
  return [...PARTS, ...more];
}
function scenariosOf(state: DataState): Scenario[] {
  if (state === "empty") return [];
  if (state === "long") return SCENARIOS.map((s, i) => (i ? s : { ...s, name: s.name + LONG }));
  return SCENARIOS;
}

/** Пакеты, команды которых не использует ни одно задание: прежние версии и наборы состояний */
function spareOf(state: DataState): Command[] {
  if (state === "empty") return [];
  const old = (pack: string, version: string, sha: string) =>
    PARTS.filter((p) => p.pack === pack).map((p) => ({ ...commandOf(p), version, sha }));
  const one = (pack: string, version: string): Command => ({
    command: "run",
    pack,
    version,
    sha: "5d0e6a913c48",
    outcomes: ["ok", "failed"],
    inputs: [],
  });
  return [
    ...old("agt-code-tools", "0.0.9", "c07a55e1b2d4"),
    ...old("agt-tools", "0.3.1", "77f1d0a4c9e2"),
    ...(state === "long" ? [one("agt-compatibility-check-and-internal-catalog-publication", "12.10.3")] : []),
    ...(state === "many" ? Array.from({ length: 40 }, (_, i) => one(`agt-extra-${i + 1}`, "1.0.0")) : []),
  ];
}
/** Где установлены учебные пакеты; остальные — только на узле управления */
const PLACES_OF: Readonly<Record<string, readonly string[]>> = {
  "agt-code-tools@0.1.0": ["Узел управления", "Постоянный стенд"],
  "agt-tools@0.3.2": ["Узел управления", VM],
};

interface Drafts {
  /** Сценарии, которые создали кнопкой «+» */
  created: readonly Scenario[];
  scenarios: Readonly<Record<string, Scenario>>;
  saved: Readonly<Record<string, Scenario>>;
  parts: Readonly<Record<string, Part>>;
  savedParts: Readonly<Record<string, Part>>;
  createdParts: readonly Part[];
  /** Удалённые сценарии и задания */
  gone: readonly string[];
  /** Запуски, которые начал пользователь */
  launched: readonly WorkRun[];
  /** Запуски, которые остановил пользователь: всё или текущее задание */
  ended: Readonly<Record<string, readonly ("run" | "task")[]>>;
  /** Запуски, которые ждали включения сценария и начались */
  begun: readonly string[];
  /** Команды пакетов, которые установил пользователь */
  installed: readonly Command[];
  /** Среды этих пакетов */
  places: Readonly<Record<string, readonly string[]>>;
  /** Удалённые учебные пакеты */
  gonePacks: readonly string[];
  /** Открытое окно */
  asking: Asking | null;
}
export type Asking = { what: "run" | "dropScenario" | "dropPart" | "dropPack"; id: string } | { what: "install" };
/** Команда пакета: её запускает задание */
export type Command = Pick<Part, "command" | "pack" | "version" | "sha" | "outcomes" | "inputs">;
export const packId = (c: Pick<Command, "pack" | "version">) => `${c.pack}@${c.version}`;
export const commandId = (c: Command) => `${packId(c)}:${c.command}`;
const commandOf = ({ command, pack, version, sha, outcomes, inputs }: Command): Command => ({
  command,
  pack,
  version,
  sha,
  outcomes,
  inputs,
});
/** Установленный пакет одной версии */
export interface Pack extends Pick<Command, "pack" | "version" | "sha"> {
  id: string;
  places: readonly string[];
  commands: number;
  /** Задания, которые запускают его команды; неприменённый выбор — тоже */
  parts: readonly Part[];
}
/** Имена по алфавиту, новая версия выше */
const byPack = (a: Pack, b: Pack) =>
  a.pack.localeCompare(b.pack, "ru", { numeric: true }) || b.version.localeCompare(a.version, "ru", { numeric: true });
/** Система убирает пакет со всех сред вместе с командами */
export const dropPack = (id: string) =>
  drafts.setState((d) => ({
    installed: d.installed.filter((c) => packId(c) !== id),
    gonePacks: [...d.gonePacks, id],
  }));
/** Правки живут до перезагрузки: сервера у прототипа нет */
export const drafts = createStore<Drafts>(() => ({
  created: [],
  scenarios: {},
  saved: {},
  parts: {},
  savedParts: {},
  createdParts: [],
  gone: [],
  launched: [],
  ended: {},
  begun: [],
  installed: [],
  places: {},
  gonePacks: [],
  asking: null,
}));
export const ask = (asking: Asking | null) => drafts.setState({ asking });
export function useWork() {
  const state = useProto((s) => s.data);
  const d = useStore(drafts);
  const { created, saved, savedParts, createdParts } = d;
  const here = (x: { id: string }) => !d.gone.includes(x.id);
  const scenarios = [...scenariosOf(state), ...created].filter(here).map((s) => saved[s.id] ?? s);
  const parts = [...partsOf(state), ...createdParts].filter(here).map((p) => savedParts[p.id] ?? p);
  const runs = [...d.launched, ...(state === "empty" ? [] : RUNS)]
    .filter((r) => !d.gone.includes(r.scenario))
    .map((r) => {
      const items = scenarios.find((s) => s.id === r.scenario)?.items ?? [];
      return (d.ended[r.id] ?? []).reduce<WorkRun>((x, what) => endRun(x, what, items), begin(r, d.begun, items));
    });
  // Пакет живёт сам по себе: задание удалили или перевели на другую версию — его команды остаются
  const commands = new Map(
    [...[...partsOf(state), ...spareOf(state)].filter((c) => !d.gonePacks.includes(packId(c))), ...d.installed].map(
      (c): [string, Command] => [commandId(c), commandOf(c)],
    ),
  );
  const packs = [...Map.groupBy(commands.values(), packId)]
    .flatMap(([id, [first, ...rest]]): Pack[] => {
      if (!first) return [];
      const { pack, version, sha } = first;
      const at = (p: Part | undefined) => p !== undefined && p.command !== "" && packId(p) === id;
      return [
        {
          id,
          pack,
          version,
          sha,
          places: d.places[id] ?? PLACES_OF[id] ?? PLACES.slice(0, 1),
          commands: rest.length + 1,
          parts: parts.filter((p) => at(p) || at(d.parts[p.id])),
        },
      ];
    })
    .sort(byPack);
  return {
    scenarios,
    parts,
    runs,
    commands: [...commands.values()],
    packs,
    /** Их можно запускать: без начатых, которые ещё не создали */
    ready: {
      scenarios: scenarios.filter((s) => !isFresh(s.id, d)),
      parts: parts.filter((p) => !isFreshPart(p.id, d)),
    },
    scenarioName: (id: string) => scenarios.find((s) => s.id === id)?.name ?? id,
    partName: (id: string) => parts.find((p) => p.id === id)?.name ?? id,
  };
}
/** Создан, но ещё не применён */
export const isFresh = (id: string, d: Drafts) => d.created.some((s) => s.id === id) && !d.saved[id];
const nextId = (prefix: string, all: readonly { id: string }[]) => {
  let n = all.length + 1;
  while (all.some((x) => x.id === `${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
};
/** Копия сценария: выключена, код задают заново. */
export function copyScenario(s: Scenario): string {
  const { created } = drafts.getState();
  const id = nextId("new", created);
  drafts.setState({ created: [...created, { ...s, id, code: "", name: `${s.name} (копия)`, enabled: false }] });
  return id;
}
export function copyPart(p: Part): string {
  const { createdParts } = drafts.getState();
  const id = nextId("new-part", createdParts);
  drafts.setState({ createdParts: [...createdParts, { ...p, id, code: "", name: `${p.name} (копия)` }] });
  return id;
}
/** Запуск ждал, пока сценарий выключен */
const begin = (r: WorkRun, begun: readonly string[], items: readonly Item[]): WorkRun =>
  begun.includes(r.id) ? { ...r, state: "now", time: "0 мин", trace: firstTrace(items) } : r;
/** «Применить» сценарий: включённый начинает запуски, которые его ждали */
export const applyScenario = (id: string, s: Scenario) =>
  drafts.setState((d) => ({
    saved: { ...d.saved, [id]: s },
    scenarios: Object.fromEntries(Object.entries(d.scenarios).filter(([key]) => key !== id)),
    begun: s.enabled
      ? [...d.begun, ...RUNS.filter((r) => r.scenario === id && r.state === "wait").map((r) => r.id)]
      : d.begun,
  }));
/** Отмена запуска снимает и текущее задание. Отмена задания — его сбой: без своей ветки он заканчивает сценарий */
export function endRun(r: WorkRun, what: "run" | "task", items: readonly Item[] = []): WorkRun {
  const part = nowOf(r.trace)?.part;
  const at = worksIn(items).find((x) => x.c === "run" && x.part === part);
  const branch = what === "task" && at?.c === "run" ? at.on?.failed : undefined;
  const state = what === "run" ? "cancelled" : "failed";
  const end = (trace: readonly Trace[]): Trace[] =>
    trace.map((x) => {
      if ("rounds" in x) return { ...x, rounds: x.rounds.map(end) };
      if (x.state === "now")
        return branch
          ? { ...x, state, note: "Отменил root. Дальше — по ветке «сбой»", sub: firstTrace(branch) }
          : { ...x, state, note: "Отменил root" };
      return x.sub ? { ...x, sub: end(x.sub) } : x;
    });
  return { ...r, state: branch ? "now" : state, trace: end(r.trace) };
}
export const cancelRun = (id: string, what: "run" | "task") =>
  drafts.setState((d) => ({ ended: { ...d.ended, [id]: [...(d.ended[id] ?? []), what] } }));
/** Повтор без пунктов система не выполняет */
export const hasEmptyLoop = (items: readonly Item[]): boolean =>
  items.some((x) => (x.c === "loop" && !x.items.length) || insideOf(x).some(hasEmptyLoop));
/** Вложенные списки пункта */
const insideOf = (x: Item): Item[][] =>
  x.c === "run"
    ? Object.values(x.on ?? {})
    : x.c === "ctl"
      ? [x.yes ?? [], x.no ?? []]
      : x.c === "loop"
        ? [x.items, x.out ?? []]
        : [];
/** Сколько уровней веток под пунктом */
const levelsOf = (x: Item): number =>
  Math.max(0, ...insideOf(x).map((list) => (list.length ? 1 + Math.max(...list.map(levelsOf)) : 0)));
const hasLoop = (x: Item): boolean => x.c === "loop" || insideOf(x).flat().some(hasLoop);
/** Можно ли повторять пункт: повтора в повторе нет, а ветки станут на уровень глубже */
export const canRepeat = (x: Item, depth: number, deepest: number) =>
  !isJump(x) && !hasLoop(x) && depth + 1 + levelsOf(x) <= deepest;
/** Куда «В повтор» поставит пункт: в соседний повтор, а без соседнего — в новый */
export const loopBeside = (items: readonly Item[], i: number): "above" | "below" | "new" =>
  items[i - 1]?.c === "loop" ? "above" : items[i + 1]?.c === "loop" ? "below" : "new";
export function intoLoop(items: readonly Item[], i: number): Item[] {
  const x = items[i];
  if (!x) return [...items];
  const beside = loopBeside(items, i);
  if (beside === "new") return items.with(i, { c: "loop", max: 3, items: [x] });
  const at = beside === "above" ? i - 1 : i + 1;
  const loop = items[at];
  if (loop?.c !== "loop") return [...items];
  return items
    .with(at, { ...loop, items: beside === "above" ? [...loop.items, x] : [x, ...loop.items] })
    .toSpliced(i, 1);
}
/** Вне повтора раундов нет. Ветка из одного перехода пропадает: у исхода снова то, что без ветки */
function withoutRounds(x: Item): Item {
  const clean = (list: Item[]) => list.filter((y) => y.c !== "continue" && y.c !== "break").map(withoutRounds);
  if (x.c === "ctl") return { ...x, ...(x.yes && { yes: clean(x.yes) }), ...(x.no && { no: clean(x.no) }) };
  if (x.c !== "run" || !x.on) return x;
  const on = Object.entries(x.on).flatMap(([o, list]) => {
    const left = clean(list);
    return list.length && !left.length ? [] : [[o, left] as const];
  });
  return { ...x, on: Object.fromEntries(on) };
}
/** Пункт k повтора at — наружу: первый встаёт перед повтором, остальные — после. Последний забирает повтор с собой */
export function outOfLoop(items: readonly Item[], at: number, k: number): Item[] {
  const loop = items[at];
  const inner = loop?.c === "loop" ? loop.items[k] : undefined;
  if (loop?.c !== "loop" || !inner) return [...items];
  const x = withoutRounds(inner);
  if (loop.items.length === 1) return items.with(at, x);
  const rest = { ...loop, items: loop.items.toSpliced(k, 1) };
  return items.toSpliced(at, 1, ...(k ? [rest, x] : [x, rest]));
}
/** С чего начинается ход: первое задание */
function firstTrace(items: readonly Item[]): Trace[] {
  const [x] = items.filter((i) => i.c === "run" || i.c === "loop");
  if (!x) return [];
  if (x.c === "loop") return [{ max: x.max, rounds: [firstTrace(x.items)] }];
  return x.c === "run" ? [{ part: x.part, state: "now", time: "0 мин" }] : [];
}
/** Запуск начинается сразу; дальше первого задания в прототипе он не идёт. */
export function launch(s: Scenario, subject: string) {
  const { launched } = drafts.getState();
  const at = new Date().toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
  const run: WorkRun = {
    id: `w-${1043 + launched.length}`,
    scenario: s.id,
    subject,
    at: `сегодня, ${at}`,
    time: "0 мин",
    state: "now",
    trace: firstTrace(s.items),
  };
  drafts.setState({ launched: [run, ...launched] });
}
/** Новый сценарий: выключен и без заданий. Если один уже начат, открывает его. */
export function createScenario(name: string): string {
  const d = drafts.getState();
  const begun = d.created.find((s) => isFresh(s.id, d));
  if (begun) return begun.id;
  const id = nextId("new", d.created);
  const blank: Scenario = {
    id,
    code: "",
    name,
    about: "",
    enabled: false,
    stops: "none",
    maxTimeMin: 60,
    maxTokensK: 1000,
    inputs: [],
    items: [],
  };
  drafts.setState({ created: [...d.created, blank] });
  return id;
}
export const isFreshPart = (id: string, d: Drafts) => d.createdParts.some((p) => p.id === id) && !d.savedParts[id];
/** Новое задание: команду выбирают на его странице. Если одно уже начато, открывает его. */
export function createPart(name: string): string {
  const d = drafts.getState();
  const begun = d.createdParts.find((p) => isFreshPart(p.id, d));
  if (begun) return begun.id;
  const id = nextId("new-part", d.createdParts);
  const blank = part(id, name, "", "", { code: "", pack: "", version: "", sha: "", outcomes: [] });
  drafts.setState({ createdParts: [...d.createdParts, blank] });
  return id;
}
export const useDraft = <T>(get: (s: Drafts) => T) => useStore(drafts, get);

/** Части, которые запускает ход сценария, без повторов */
export function partsIn(items: readonly Item[]): string[] {
  const walk = (list: readonly Item[]): string[] =>
    list.flatMap((x) => [...(x.c === "run" ? [x.part] : []), ...insideOf(x).flatMap(walk)]);
  return [...new Set(walk(items))];
}
export const usedBy = (id: string, scenarios: readonly Scenario[]) =>
  scenarios.filter((s) => partsIn(s.items).includes(id));
/** Действия, задания и ход выполнения вместе с вложенными; без повторов и остановок */
export function worksIn(items: readonly Item[]): (RunItem | ActItem | CtlItem)[] {
  return items.flatMap((x) => [
    ...(x.c === "run" || x.c === "act" || x.c === "ctl" ? [x] : []),
    ...insideOf(x).flatMap(worksIn),
  ]);
}
/** Сценарий шагами правила: так его читают и проверяют. Ветки «да» и «нет» остаются ветками */
export function stepsOf(items: readonly Item[]): RuleStep[] {
  return items.flatMap((x): RuleStep[] => {
    if (x.c === "loop") return [...stepsOf(x.items), ...stepsOf(x.out ?? [])];
    if (isJump(x) || x.c === "todo") return [];
    if (x.c === "ctl")
      return [hasBranches(x.step) ? { ...x.step, yes: stepsOf(x.yes ?? []), no: stepsOf(x.no ?? []) } : x.step];
    if (x.c === "act") return [x.step];
    return [taskStep(x.part, x), ...Object.values(x.on ?? {}).flatMap(stepsOf)];
  });
}
const callFields = ({ params, timeoutMin }: Call) => ({
  ...(params && Object.keys(params).length > 0 && { params }),
  ...(timeoutMin !== undefined && { timeoutMin }),
});
/** Задание и сценарий в правиле — действия системы rule.runtask и rule.runscenario: источник «rule» в контракте есть, новые только коды */
export const taskStep = (id: string, call: Call = {}) =>
  ({ source: "rule", action: "runtask", task: id, ...callFields(call) }) as RuleAction;
export const scenarioStep = (id: string, call: Call = {}) =>
  ({ source: "rule", action: "runscenario", scenario: id, ...callFields(call) }) as RuleAction;
/** С чем шаг запускает задание или сценарий */
export const callOf = (s: RuleStep): Call => callFields(s as Call);
export function scenarioOf(s: RuleStep): string | null {
  if (isControl(s) || !("source" in s) || s.action !== "runscenario") return null;
  const { scenario } = s as unknown as { scenario?: unknown };
  return typeof scenario === "string" ? scenario : "";
}
/** Первое поле, которое обязательно, но пусто */
export const lackOf = (inputs: readonly Input[], { params = {} }: Call) =>
  inputs.find((f) => f.required && !params[f.name]?.trim())?.name;
/** Значения полей, которых у задания или сценария больше нет: система их не примет */
export const staleOf = (inputs: readonly Input[], { params = {} }: Call) =>
  Object.keys(params).filter((name) => !inputs.some((f) => f.name === name));
/** Ветка исхода, в которой не выбрали, что выполнить */
export const hasTodo = (items: readonly Item[]): boolean =>
  items.some((x) => x.c === "todo" || insideOf(x).some(hasTodo));
/** Почему систему такой ход не устроит; "" — всё в порядке */
export function flowProblem(items: readonly Item[], parts: readonly Part[]): string {
  const works = worksIn(items);
  if (!works.some((x) => x.c !== "ctl")) return "В ходе сценария нет ни задания, ни действия";
  if (hasEmptyLoop(items)) return "Внутри повтора нет пунктов";
  if (hasTodo(items)) return "В ветке исхода не выбрано, что выполнить";
  for (const x of works) {
    if (x.c !== "run" || !x.on) continue;
    const part = parts.find((p) => p.id === x.part);
    const gone = part && OUTCOMES.find((o) => x.on?.[o] && !part.outcomes.includes(o));
    if (gone) return `«${part.name}»: исхода «${OUTCOME_TEXT[gone]}» у задания больше нет`;
  }
  return "";
}
/** Чего не хватает запускам заданий и сценариев */
export function callProblem(
  steps: readonly RuleStep[],
  { scenarios, parts }: { scenarios: readonly Scenario[]; parts: readonly Part[] },
): string {
  for (const step of allSteps(steps)) {
    const task = taskOf(step);
    const scenario = scenarioOf(step);
    if (task === null && scenario === null) continue;
    const found = task === null ? scenarios.find((s) => s.id === scenario) : parts.find((p) => p.id === task);
    if (!found) return `${task === null ? "Сценария" : "Задания"} «${task ?? scenario}» больше нет`;
    if ("enabled" in found && !found.enabled) return `Сценарий «${found.name}» выключен`;
    const lack = lackOf(found.inputs, callOf(step));
    if (lack !== undefined) return `«${found.name}»: не заполнено поле «${lack}»`;
    const [stale] = staleOf(found.inputs, callOf(step));
    if (stale !== undefined) return `«${found.name}»: поля «${stale}» больше нет`;
  }
  return "";
}
export function taskOf(s: RuleStep): string | null {
  if (isControl(s) || !("source" in s) || s.action !== "runtask") return null;
  const { task } = s as unknown as { task?: unknown };
  return typeof task === "string" ? task : "";
}
/** Правила, которые запускают задание */
export const rulesWith = (id: string, rules: readonly Rule[]) =>
  rules.filter((r) => allSteps(r.steps).some((s) => taskOf(s) === id));
/** Правила, которые запускают сценарий */
export const rulesOf = (id: string, rules: readonly Rule[]) =>
  rules.filter((r) => allSteps(r.steps).some((s) => scenarioOf(s) === id));
/** Где идёт запуск: «раунд 3 из 5 · Сборка и тесты» */
export function nowOf(trace: readonly Trace[]): { part: string; round?: number; max?: number } | null {
  for (const x of trace) {
    if ("rounds" in x) {
      const found = nowOf(x.rounds.at(-1) ?? []);
      if (found) return { ...found, round: x.rounds.length, max: x.max };
    } else if (x.state === "now") return { part: x.part };
    else if (x.sub) {
      const found = nowOf(x.sub);
      if (found) return found;
    }
  }
  return null;
}
