import { useId, useState, type ReactNode } from "react";
import { Switch } from "../../../form/Field";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { toast } from "../../../ui/toasts";
import { NumberInput, PageHead } from "../parts";
import { useLists } from "../queries";
import { usePage } from "../view";
import { drafts, isFreshPart, OUTCOME_TEXT, OUTCOMES, rulesWith, usedBy, useDraft, useWork, type Part } from "./data";
import { WorkFoot } from "./flow";
import { newOf, useNouns } from "./names";
import { Gone } from "./ScenarioPage";

const PLACES = ["Узел управления", "Постоянный стенд", "Одноразовая ВМ без сети"];
const MODELS = ["Codex, большая", "Codex, малая", "Agy, большая", "Agy, малая"];
const without = <T,>(all: Readonly<Record<string, T>>, id: string) =>
  Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));

/** Карточка части: что запускает, где, с какой моделью и кто её использует. */
export function PartPage({ id }: { id: string }) {
  const { parts, scenarios } = useWork();
  const { whole, part } = useNouns();
  const { open } = usePage();
  const { rules } = useLists();
  const draft = useDraft((s) => s.parts[id]);
  const fresh = useDraft((d) => isFreshPart(id, d));
  const was = parts.find((p) => p.id === id);
  if (!was) return <Gone />;
  const p = draft ?? was;
  const uses = usedBy(id, scenarios);
  const inRules = rulesWith(id, rules);
  const users = [...uses, ...inRules];
  const edit = (more: Partial<Part>) => drafts.setState((d) => ({ parts: { ...d.parts, [id]: { ...p, ...more } } }));
  const reset = () => {
    drafts.setState((d) => ({
      parts: without(d.parts, id),
      ...(fresh && { createdParts: d.createdParts.filter((x) => x.id !== id) }),
    }));
    if (fresh) open({ type: "library" });
  };
  const code = p.code?.trim();
  const taken = fresh && parts.some((x) => x.id !== id && (x.code ?? x.id) === code);
  const need = [
    !p.name.trim() && "имя",
    fresh && !code && "код",
    taken && "другой код (этот уже занят)",
    !p.command && "команда пакета",
  ]
    .filter(Boolean)
    .join(", ");
  // Новое задание берёт команду любого пакета, готовое — только своего
  const commands = fresh ? parts.filter((x) => x.command && x.id !== id) : parts.filter((x) => x.pack === p.pack);
  const setCommand = (command: string) => {
    const from = commands.find((x) => x.command === command);
    if (!fresh) edit({ command });
    else if (from) edit({ command, pack: from.pack, version: from.version, sha: from.sha, outcomes: from.outcomes });
    else edit({ command: "", pack: "", version: "", sha: "", outcomes: [] });
  };
  const dirty = JSON.stringify(p) !== JSON.stringify(was);
  const why = users.length ? `Сначала убрать отсюда: ${users.map((s) => s.name).join(", ")}` : undefined;
  return (
    <>
      <PageHead
        under={part.many}
        title={
          <span className="rl-h1" title={p.name}>
            <span className="rl-ic">
              <Icon name="puzzle" size={14} />
            </span>{" "}
            {p.name}
          </span>
        }
        sub={p.about}
        actions={
          !fresh && (
            <Button
              small
              danger
              disabled={users.length > 0}
              title={why}
              onClick={() => toast("Прототип: удаления нет")}
            >
              Удалить…
            </Button>
          )
        }
      />
      <div className="sc">
        <Sections
          page="work.part"
          items={[
            {
              id: "what",
              title: "Что запускает",
              sum: p.command || "команда не выбрана",
              actions: (
                <Button small onClick={() => toast("Прототип: установки нет")}>
                  Установить пакет…
                </Button>
              ),
              body: (
                <>
                  <div className="g">
                    <Text label="Имя" value={p.name} onChange={(name) => edit({ name })} />
                    {fresh ? (
                      <Text
                        label="Код"
                        value={p.code ?? ""}
                        placeholder="agt.review"
                        hint="Код потом не изменить"
                        onChange={(next) => edit({ code: next })}
                      />
                    ) : (
                      <Text label="Код" value={p.code ?? p.id} />
                    )}
                    <Text label="Описание" value={p.about} onChange={(about) => edit({ about })} />
                    <Pick
                      label="Команда пакета"
                      value={p.command}
                      options={[...new Set(commands.map((x) => x.command))]}
                      {...(fresh && { empty: "Выбрать команду" })}
                      onChange={setCommand}
                      hint={p.pack && `${p.pack} ${p.version} · sha256 ${p.sha}…`}
                    />
                  </div>
                  {p.outcomes.length > 0 && (
                    <div className="wk-in">
                      <span className="sub">Чем может закончиться:</span>
                      {OUTCOMES.filter((o) => p.outcomes.includes(o)).map((o) => (
                        <span key={o} className={`wk-badge ${o}`}>
                          {OUTCOME_TEXT[o]}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              ),
            },
            {
              id: "uses",
              title: `Используется в ${whole.inMany} и правилах`,
              sum: String(users.length),
              body: users.length ? (
                <div className="wk-uses">
                  {uses.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="lk"
                      onClick={() => open({ type: "scenario", id: s.id })}
                    >
                      {s.name}
                    </button>
                  ))}
                  {inRules.map((r) => (
                    <button key={r.id} type="button" className="lk" onClick={() => open({ type: "rule", id: r.id })}>
                      {r.name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="sub">Не используется</p>
              ),
            },
            {
              id: "where",
              title: "Где и сколько",
              sum: p.place,
              body: (
                <div className="g wk-g4">
                  <Pick label="Среда" value={p.place} options={PLACES} onChange={(place) => edit({ place })} />
                  <Num
                    label="Время попытки, мин"
                    max={1440}
                    value={p.timeoutMin}
                    onChange={(timeoutMin) => edit({ timeoutMin })}
                  />
                  <Num
                    label="Попыток при сбое среды"
                    max={10}
                    value={p.attempts}
                    onChange={(attempts) => edit({ attempts })}
                  />
                  <Num
                    label="Одновременно на сервере"
                    max={99}
                    value={p.parallel}
                    onChange={(parallel) => edit({ parallel })}
                  />
                </div>
              ),
            },
            { id: "model", title: "Модель", sum: p.model?.main ?? "нет", body: <ModelPart p={p} onChange={edit} /> },
          ]}
        />
      </div>
      {(fresh || dirty) && (
        <WorkFoot
          what={fresh ? newOf(part.one).toLowerCase() : part.one.toLowerCase()}
          need={need}
          fresh={fresh}
          onReset={reset}
          onApply={() => {
            drafts.setState((d) => ({ savedParts: { ...d.savedParts, [id]: p }, parts: without(d.parts, id) }));
            toast("Прототип: правка живёт до перезагрузки страницы");
          }}
        />
      )}
    </>
  );
}

function ModelPart({ p, onChange }: { p: Part; onChange: (more: Partial<Part>) => void }) {
  const id = useId();
  const [kept, setKept] = useState(p.model);
  const m = p.model;
  const set = (more: Partial<NonNullable<Part["model"]>>) => m && onChange({ model: { ...m, ...more } });
  return (
    <>
      <div className="wk-on">
        <Switch
          on={m !== null}
          labelId={id}
          onChange={() => {
            if (m) setKept(m);
            onChange({ model: m ? null : (kept ?? { main: MODELS[0] ?? "", spare: "", turns: 25, tokensK: 400 }) });
          }}
        />
        <span id={id}>Использует языковую модель</span>
      </div>
      {m && (
        <div className="g wk-g4">
          <Pick label="Основная модель" value={m.main} options={MODELS} onChange={(main) => set({ main })} />
          <Pick
            label="Когда кончилась квота"
            value={m.spare}
            options={MODELS.filter((x) => x !== m.main)}
            empty="Ждать новую квоту"
            onChange={(spare) => set({ spare })}
          />
          <Num label="Ходов на попытку" max={500} value={m.turns} onChange={(turns) => set({ turns })} />
          <Num
            label="Токенов на попытку, тысяч"
            max={10000}
            value={m.tokensK}
            onChange={(tokensK) => set({ tokensK })}
          />
        </div>
      )}
    </>
  );
}

interface TextProps {
  label: string;
  value: string;
  placeholder?: string;
  hint?: string;
  onChange?: (v: string) => void;
}
function Text({ label, value, placeholder, hint, onChange }: TextProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        readOnly={!onChange}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {hint && <p className="sub">{hint}</p>}
    </div>
  );
}
function Num(props: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <div>
      <label>{props.label}</label>
      <NumberInput min={1} {...props} />
    </div>
  );
}
interface PickProps {
  label: string;
  value: string;
  options: readonly string[];
  empty?: string;
  hint?: ReactNode;
  onChange: (v: string) => void;
}
function Pick({ label, value, options, empty, hint, onChange }: PickProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      {hint && <p className="sub">{hint}</p>}
    </div>
  );
}
