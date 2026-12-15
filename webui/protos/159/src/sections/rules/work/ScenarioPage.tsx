import { useId, useState } from "react";
import { Switch } from "../../../form/Field";
import { Button } from "../../../ui/Button";
import { ButtonChevron } from "../../../ui/Chevron";
import { IconButton } from "../parts";
import { useObjectMenu } from "./create";
import { useLists } from "../queries";
import { Icon } from "../../../ui/Icon";
import { Menu } from "../../../ui/Menu";
import { Sections } from "../../../ui/Sections";
import { toast } from "../../../ui/toasts";
import { NumberInput, PageHead, Segment } from "../parts";
import { usePage } from "../view";
import {
  applyScenario,
  ask,
  drafts,
  isFresh,
  rulesOf,
  hasEmptyLoop,
  hasTodo,
  worksIn,
  useDraft,
  useWork,
  type Input,
  type Scenario,
} from "./data";
import { FlowList, FlowScheme, StepsOf, useActProblem, useSay, WorkFoot } from "./flow";
import { newOf, useNouns } from "./names";
import { RunsTab } from "./RunsTab";

const without = <T,>(all: Readonly<Record<string, T>>, id: string) =>
  Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

/** По содержимому: правку вернули назад — применять нечего */
const differs = (a: unknown, b: unknown) => a !== b && JSON.stringify(a) !== JSON.stringify(b);

/** Карточка сценария: настройка и запуски. */
export function ScenarioPage({ id }: { id: string }) {
  const { scenarios, runs } = useWork();
  const { whole, part } = useNouns();
  const [look, setLook] = useState<"list" | "scheme">(() =>
    new URLSearchParams(window.location.search).get("look") === "scheme" ? "scheme" : "list",
  );
  const { tab, open, openTab } = usePage();
  const say = useSay();
  const { rules } = useLists();
  const menu = useObjectMenu({ type: "scenario", id }).filter((x) => x.id !== "run");
  const draft = useDraft((s) => s.scenarios[id]);
  const fresh = useDraft((d) => isFresh(id, d));
  const was = scenarios.find((s) => s.id === id);
  const shown = draft ?? was;
  const problem = useActProblem(shown);
  if (!was) return <Gone />;
  const s = draft ?? was;
  const mine = runs.filter((r) => r.scenario === id);
  const live = mine.filter((r) => r.state === "now").length;
  const edit = (next: Scenario) => drafts.setState((d) => ({ scenarios: { ...d.scenarios, [id]: next } }));
  const reset = () => {
    drafts.setState((d) => ({
      scenarios: without(d.scenarios, id),
      ...(fresh && { created: d.created.filter((x) => x.id !== id) }),
    }));
    if (fresh) open({ type: "overview" });
  };
  const code = s.code?.trim();
  const taken = fresh && scenarios.some((x) => x.id !== id && (x.code ?? x.id) === code);
  const names = s.inputs.map((f) => f.name.trim());
  const need = [
    !s.name.trim() && "имя",
    fresh && !code && "код",
    taken && "другой код (этот уже занят)",
    !worksIn(s.items).some((x) => x.c !== "ctl") && "ход сценария",
    hasEmptyLoop(s.items) && "пункты внутри повтора",
    hasTodo(s.items) && "что выполнить в ветке исхода",
    names.includes("") && "имя поля запуска",
    new Set(names).size < names.length && "разные имена полей запуска",
    s.inputs.some((f) => f.type === "список" && !f.options?.length) && "значения списка",
  ]
    .filter(Boolean)
    .join(", ");
  const changed = [
    differs(s.items, was.items) && "ход сценария",
    (s.name !== was.name || s.about !== was.about || s.enabled !== was.enabled) && "основное",
    (s.stops !== was.stops || s.maxTimeMin !== was.maxTimeMin || s.maxTokensK !== was.maxTokensK) && "пределы",
    differs(s.inputs, was.inputs) && "поля запуска",
  ].filter(Boolean);
  const starters = rulesOf(id, rules);
  const whyNot = fresh
    ? "Сначала создать сценарий"
    : changed.length
      ? "Сначала применить или сбросить правку"
      : !s.enabled
        ? "Сценарий выключен"
        : undefined;
  const at = tab === "runs" ? "runs" : "cfg";
  return (
    <>
      <PageHead
        under={whole.many}
        title={
          <span className="rl-h1" title={s.name}>
            <span className="rl-ic">
              <Icon name={s.enabled ? "circle-play" : "circle-pause"} size={14} />
            </span>{" "}
            {s.name}
          </span>
        }
        sub={say(s.items) || `Добавить ${part.many.toLowerCase()} и действия в ход сценария`}
        actions={
          <>
            <Button small disabled={whyNot !== undefined} title={whyNot} onClick={() => ask({ what: "run", id })}>
              Запустить…
            </Button>
            {menu.length > 0 && (
              <Menu
                align="end"
                items={menu}
                button={
                  <button type="button" className="btn s">
                    Ещё
                    <ButtonChevron />
                  </button>
                }
              />
            )}
          </>
        }
      >
        <div className="tabs" role="tablist">
          {(["cfg", "runs"] as const).map((x) => (
            <button
              key={x}
              type="button"
              role="tab"
              aria-selected={x === at}
              className={x === at ? "tab on" : "tab"}
              onClick={() => openTab({ type: "scenario", id }, x)}
            >
              {x === "cfg" ? "Настройка" : "Запуски"}
              {x === "runs" && <span className="acc-tabcnt"> {mine.length}</span>}
              {x === "runs" && live > 0 && <span className="wk-live"> идут: {live}</span>}
            </button>
          ))}
        </div>
      </PageHead>
      <div className="sc">
        {at === "runs" ? (
          <RunsTab runs={mine} />
        ) : (
          <Sections
            page="work.scenario"
            items={[
              {
                id: "main",
                title: whole.one,
                sum: s.enabled ? "включён" : "выключен",
                body: <Main s={s} fresh={fresh} live={live} onChange={edit} />,
              },
              {
                id: "flow",
                title: "Ход сценария",
                sum: `пунктов: ${worksIn(s.items).length}`,
                actions: (
                  <Segment
                    label="Вид хода"
                    options={[
                      { id: "list", label: "Список" },
                      { id: "scheme", label: "Схема" },
                    ]}
                    value={look}
                    onChange={setLook}
                  />
                ),
                body: <Flow s={s} look={look} onChange={edit} />,
              },
              {
                id: "limits",
                title: "Запуск и пределы",
                sum: `${s.maxTimeMin} мин`,
                body: <Limits s={s} onChange={edit} />,
              },
              {
                id: "inputs",
                title: "Что задают при запуске",
                sum: s.inputs.length ? `полей: ${s.inputs.length}` : "ничего",
                body: <Inputs inputs={s.inputs} onChange={(inputs) => edit({ ...s, inputs })} />,
              },
              {
                id: "starters",
                title: "Какие правила запускают",
                sum: String(starters.length),
                body: starters.length ? (
                  <div className="wk-uses">
                    {starters.map((r) => (
                      <button key={r.id} type="button" className="lk" onClick={() => open({ type: "rule", id: r.id })}>
                        {r.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="sub">
                    Только вручную. Чтобы сценарий запускало событие или расписание, выбрать его в правиле: «Добавить
                    действие…», группа «{whole.many}»
                  </p>
                ),
              },
            ]}
          />
        )}
      </div>
      {(fresh || changed.length > 0) && (
        <WorkFoot
          what={fresh ? newOf(whole.one).toLowerCase() : changed.join(", ")}
          need={need}
          problem={need ? "" : problem}
          fresh={fresh}
          onReset={reset}
          onApply={() => {
            applyScenario(id, s);
            toast("Прототип: правка живёт до перезагрузки страницы");
          }}
        />
      )}
    </>
  );
}
export function Gone() {
  return (
    <div className="sc">
      <div className="nt err" role="status">
        Объекта больше нет
      </div>
    </div>
  );
}

const STOPS = [
  { id: "none", label: "Без остановок" },
  { id: "start", label: "В начале" },
  { id: "end", label: "В конце" },
  { id: "both", label: "В начале и в конце" },
] as const;
interface PartProps {
  s: Scenario;
  onChange: (s: Scenario) => void;
}
function Main({ s, fresh, live, onChange }: PartProps & { fresh: boolean; live: number }) {
  const id = useId();
  return (
    <>
      <div className="wk-on">
        <Switch on={s.enabled} labelId={`${id}e`} onChange={() => onChange({ ...s, enabled: !s.enabled })} />
        <span id={`${id}e`}>Включён</span>
        {!fresh && <span className="sub wk-code">{s.code ?? s.id}</span>}
      </div>
      {!s.enabled && <p className="sub">Пока сценарий выключен, его новые запуски ждут. Вручную его не запустить</p>}
      {live > 0 && (
        <p className="sub">
          Сейчас идут запуски: {live}. Правка и выключение их не останавливают: они закончатся по прежней настройке
        </p>
      )}
      <div className="g">
        <div>
          <label htmlFor={`${id}n`}>Имя</label>
          <input id={`${id}n`} type="text" value={s.name} onChange={(e) => onChange({ ...s, name: e.target.value })} />
        </div>
        {fresh && (
          <div>
            <label htmlFor={`${id}c`}>Код</label>
            <input
              id={`${id}c`}
              type="text"
              value={s.code}
              placeholder="например, agt.review"
              onChange={(e) => onChange({ ...s, code: e.target.value })}
            />
            <p className="sub">Код потом не изменить</p>
          </div>
        )}
        <div>
          <label htmlFor={`${id}a`}>Описание</label>
          <input
            id={`${id}a`}
            type="text"
            value={s.about}
            onChange={(e) => onChange({ ...s, about: e.target.value })}
          />
        </div>
      </div>
    </>
  );
}
function Flow({ s, look, onChange }: PartProps & { look: "list" | "scheme" }) {
  const { part } = useNouns();
  return (
    <StepsOf name={s.name} items={s.items} inputs={s.inputs}>
      {look === "list" ? (
        <FlowList items={s.items} onChange={(items) => onChange({ ...s, items })} />
      ) : (
        <FlowScheme items={s.items} />
      )}
      {look === "list" && !s.items.some((x) => x.c === "loop") && (
        <p className="sub">
          Чтобы при неудаче попробовать ещё раз, нажать «В повтор» в строке каждого пункта, который надо повторять.
        </p>
      )}
      <p className="sub">
        Сценарий выполняет {part.many.toLowerCase()} и действия по порядку. Следующий пункт начинается, когда закончился
        предыдущий. Если исход не настроен, после успеха сценарий продолжается, а после другого исхода заканчивается со
        сбоем. Если действие не выполнено, сценарий продолжается.
      </p>
    </StepsOf>
  );
}
function Limits({ s, onChange }: PartProps) {
  return (
    <>
      <div className="g wk-g4">
        <div className="wk-stops">
          <label>Ждать решения человека</label>
          <Segment
            label="Ждать решения человека"
            options={STOPS}
            value={s.stops}
            onChange={(stops) => onChange({ ...s, stops })}
          />
        </div>
        <div>
          <label>Предел времени на запуск, мин</label>
          <NumberInput
            label="Предел времени на запуск, мин"
            min={1}
            max={10000}
            value={s.maxTimeMin}
            onChange={(maxTimeMin) => onChange({ ...s, maxTimeMin })}
          />
        </div>
        <div>
          <label>Предел токенов на запуск, тысяч</label>
          <NumberInput
            label="Предел токенов на запуск, тысяч"
            min={1}
            max={100000}
            value={s.maxTokensK}
            onChange={(maxTokensK) => onChange({ ...s, maxTokensK })}
          />
        </div>
      </div>
      <p className="sub">Время и токены всех заданий запуска складываются</p>
    </>
  );
}
const TYPES: readonly Input["type"][] = ["строка", "целое", "число", "да/нет", "список", "несколько строк"];
/** Поля запуска. Их значения подставляют в параметры заданий и в тексты: {Имя}. */
function Inputs({ inputs, onChange }: { inputs: Input[]; onChange: (inputs: Input[]) => void }) {
  return (
    <>
      {!inputs.length && <p className="sub">Сценарий запускают без параметров</p>}
      {inputs.map((f, i) => {
        const set = (more: Partial<Input>) => onChange(inputs.with(i, { ...f, ...more }));
        const n = i + 1;
        return (
          <div key={i} className="rl-row" role="group" aria-label={`Поле ${n}`}>
            <div className="rl-n">{n}</div>
            <input
              type="text"
              className="wk-input"
              aria-label={`Поле ${n}: имя`}
              placeholder="Имя поля"
              value={f.name}
              onChange={(e) => set({ name: e.target.value })}
            />
            <select
              className="wk-type"
              aria-label={`Поле ${n}: тип`}
              value={f.type}
              onChange={(e) => set({ type: TYPES.find((x) => x === e.target.value) ?? "строка" })}
            >
              {TYPES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {f.type === "список" && (
              <Choices value={f.options ?? []} label={`Поле ${n}: значения`} onChange={(options) => set({ options })} />
            )}
            <label className="wk-check">
              <input type="checkbox" checked={f.required} onChange={() => set({ required: !f.required })} />{" "}
              обязательное
            </label>
            <span className="wk-gap" />
            <IconButton icon="x" label={`Убрать поле ${n}`} onClick={() => onChange(inputs.toSpliced(i, 1))} />
          </div>
        );
      })}
      <div className="rl-foot">
        <Button small onClick={() => onChange([...inputs, { name: "", type: "строка", required: false }])}>
          <Icon name="plus" /> Поле
        </Button>
      </div>
      <p className="sub">
        Значение поля можно подставить в параметры заданий и в тексты действий: имя поля в фигурных скобках
      </p>
    </>
  );
}
const splitList = (text: string) =>
  text
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
/** Значения списка через запятую: текст живёт здесь, чтобы запятая не пропадала при наборе. */
function Choices(props: { value: readonly string[]; label: string; onChange: (v: string[]) => void }) {
  const { value, label, onChange } = props;
  const [typed, setText] = useState(value.join(", "));
  // «Сбросить» и соседнее поле меняют значение снаружи: тогда верен список, а не набранное
  const text = splitList(typed).join() === value.join() ? typed : value.join(", ");
  return (
    <input
      type="text"
      className="wk-input"
      aria-label={label}
      placeholder="Значения через запятую"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(splitList(e.target.value));
      }}
    />
  );
}
