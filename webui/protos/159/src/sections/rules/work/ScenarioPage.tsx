import { useId, useState } from "react";
import { Switch } from "../../../form/Field";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { toast } from "../../../ui/toasts";
import { NumberInput, PageHead, Segment } from "../parts";
import { usePage } from "../view";
import { drafts, isFresh, worksIn, useDraft, useWork, type Scenario } from "./data";
import { FlowList, FlowScheme, StepsOf, useActProblem, useSay, WorkFoot } from "./flow";
import { useNouns } from "./names";
import { RunsTab } from "./RunsTab";

const without = <T,>(all: Readonly<Record<string, T>>, id: string) =>
  Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

/** Карточка сценария: настройка и запуски. */
export function ScenarioPage({ id }: { id: string }) {
  const { scenarios, runs } = useWork();
  const { whole, part } = useNouns();
  const [look, setLook] = useState<"list" | "scheme">(() =>
    new URLSearchParams(window.location.search).get("look") === "scheme" ? "scheme" : "list",
  );
  const { tab, open, openTab } = usePage();
  const say = useSay();
  const draft = useDraft((s) => s.scenarios[id]);
  const fresh = useDraft((d) => isFresh(id, d));
  const was = scenarios.find((s) => s.id === id);
  const shown = draft ?? was;
  const problem = useActProblem(shown?.name ?? "", shown?.items ?? []);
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
  const need = [
    !s.name.trim() && "имя",
    fresh && !code && "код",
    taken && "другой код (этот уже занят)",
    fresh && !worksIn(s.items).length && "ход сценария",
  ]
    .filter(Boolean)
    .join(", ");
  const changed = [
    s.items !== was.items && "ход сценария",
    (s.name !== was.name || s.about !== was.about || s.enabled !== was.enabled) && "основное",
    (s.stops !== was.stops || s.maxTimeMin !== was.maxTimeMin || s.maxTokensK !== was.maxTokensK) && "пределы",
  ].filter(Boolean);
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
          <Button
            small
            disabled={fresh || !s.enabled || changed.length > 0}
            onClick={() => toast("Прототип: запуска нет")}
          >
            Запустить…
          </Button>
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
                body: <Main s={s} fresh={fresh} onChange={edit} />,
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
            ]}
          />
        )}
      </div>
      {(fresh || changed.length > 0) && (
        <WorkFoot
          what={fresh ? `новый ${whole.one.toLowerCase()}` : changed.join(", ")}
          need={need}
          problem={problem}
          fresh={fresh}
          onReset={reset}
          onApply={() => {
            drafts.setState((d) => ({ saved: { ...d.saved, [id]: s }, scenarios: without(d.scenarios, id) }));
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
  { id: "end", label: "В конце" },
  { id: "both", label: "В начале и в конце" },
] as const;
interface PartProps {
  s: Scenario;
  onChange: (s: Scenario) => void;
}
function Main({ s, fresh, onChange }: PartProps & { fresh: boolean }) {
  const id = useId();
  return (
    <>
      <div className="wk-on">
        <Switch on={s.enabled} labelId={`${id}e`} onChange={() => onChange({ ...s, enabled: !s.enabled })} />
        <span id={`${id}e`}>Включён</span>
        {!fresh && <span className="sub wk-code">{s.code ?? s.id}</span>}
      </div>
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
              placeholder="agt.review"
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
    <StepsOf name={s.name} items={s.items}>
      {look === "list" ? (
        <FlowList items={s.items} onChange={(items) => onChange({ ...s, items })} />
      ) : (
        <FlowScheme items={s.items} />
      )}
      <p className="sub">
        Сценарий выполняет {part.many.toLowerCase()} и действия по порядку. Следующий пункт начинается, когда закончился
        предыдущий. Если исход не настроен, после успеха сценарий продолжается, а после другого исхода заканчивается со
        сбоем.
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
      <div className="wk-in">
        <span className="sub">Задают при запуске:</span>
        {!s.inputs.length && <span>ничего</span>}
        {s.inputs.map((f) => (
          <span key={f.name} className="wk-field" title={`${f.name}: ${f.type}`}>
            {f.name}
            {f.required && " *"}
          </span>
        ))}
      </div>
    </>
  );
}
