import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { SubKindNote } from "../SubKindNote";
import { useNav } from "../../../core/nav/nav";
import { Button } from "../../../ui/Button";
import { Switch } from "../../Field";
import { matches } from "../../../ui/pages";
import { closeWizard, editWizard, ruleFor, type WizardDraft } from "./draft";
import { stemHit } from "../subKinds";
import { describedOf, groupOf, GROUPS, orderOf, SYNONYMS, type GroupId } from "./groups";
import { limitOf, type Choice } from "./plan";
import type { WizardPlan } from "./usePlan";

const ANALYTICS = ["meta", "faceTV", "faceVA", "faceVL"] as const;
const LONG = 8;
const models = (list: readonly string[]) =>
  list.slice(0, 2).join(", ") + (list.length > 2 ? ` +${list.length - 2}` : "");

/** Шаг «Что создать»: один вид детектора. Виды — группами по задаче, слева — столбец групп. */
export function WhatStep({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const [query, setQuery] = useState("");
  // Поиск и группа не сжимают окно: поле поиска и столбец групп не уезжают из-под курсора
  const wrap = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const h = wrap.current?.offsetHeight ?? 0;
    if (h > tall) setTall(h);
  }, [tall, plan.ready, plan.choices.length]);
  const locked = draft.camera ? plan.cameras[0] : undefined;
  // На одной камере вид, который уже есть, значит «ещё один»: повтор включается сам.
  // Действие правила идёт за видом, пока правило — то, что предложила консоль
  const pick = (choice: Choice) =>
    editWizard((d) =>
      d.choice === choice.key
        ? {}
        : {
            choice: choice.key,
            values: {},
            zones: {},
            again: !!locked && plan.same(choice, locked) > 0,
            againOff: false,
            rule: ruleFor(d.rule, choice),
          },
    );
  // Сколько таких уже есть на камере: на всех потоках и на выбранном
  const have = (c: Choice) => {
    if (!locked) return "";
    const all = plan.same(c, locked, true);
    const n = plan.same(c, locked);
    if (!all) return "";
    if (all === n) return t("det.wz.have", { n: all });
    const stream = plan.streams[plan.ask.stream]?.name ?? "";
    return t("det.wz.haveOn", { n: all, stream, m: n });
  };
  // Описание вида; у «Пересечения линии» — подсказка про соседний вид, когда он есть в списке
  const describe = (c: Choice) => {
    const code = describedOf(c);
    if (!code) return "";
    const near = plan.choices.find((x) => x.key === "a:wrongDirection");
    return code === "linecross" && near ? t("det.wz.desc.linecrossMore", { n: near.name }) : t(`det.wz.desc.${code}`);
  };
  const about = (c: Choice) => {
    if (c.option)
      return draft.camera
        ? have(c)
        : [t("det.wz.able", { n: c.cameras }), models(c.models)].filter(Boolean).join(" · ");
    if (c.values["analyticsKind"] === undefined) return [have(c), describe(c)].filter(Boolean).join(" · ");
    const own = ANALYTICS.find((k) => k === c.values["analyticsKind"]);
    const events = plan.eventsOf(c).map((e) => e.label);
    const kind =
      describe(c) ||
      (own
        ? t(`det.wz.about.${own}`)
        : events.length
          ? t("det.wz.events", { names: events.join(", ") })
          : t("det.wz.eventsNone"));
    return [have(c), kind].filter(Boolean).join(" · ");
  };
  // Вид с пределом больше одного выбирается, даже если он уже есть: повтор включают на этом же шаге
  const lineOf = (choice: Choice): Line => {
    if (!locked) return { choice, about: about(choice), why: "" };
    const clash = plan.clash(choice, locked);
    const refusal = plan.refusal(choice, locked, limitOf(choice, locked) !== 1);
    const why = clash?.text ?? plan.why(choice, locked, limitOf(choice, locked) !== 1);
    const unit = clash?.unit ?? (refusal && "unit" in refusal ? refusal.unit : undefined);
    return { choice, about: about(choice), why, ...(unit && { go: unit }) };
  };
  const title = (id: GroupId) => (id === "pm" ? t("det.wz.profileM") : t(`det.wz.grp.${id}`));
  // Строка ищется по имени, описанию, синонимам и имени группы; пустая группа скрыта
  const words = query.trim();
  const lines = plan.choices.map(lineOf);
  const byGroup = GROUPS.map(({ id }) => {
    const all = lines.filter((l) => groupOf(l.choice) === id).toSorted((a, b) => orderOf(a.choice) - orderOf(b.choice));
    const found = all.filter((l) => {
      const text = [l.choice.name, l.why || l.about, SYNONYMS[l.choice.key], title(id)].filter(Boolean).join(" ");
      return !words || matches(words, text) || stemHit(words, text);
    });
    return { id, found };
  }).filter((g) => g.found.length > 0);
  const shown = byGroup.reduce((n, g) => n + g.found.length, 0);
  // Выбранная группа показывает только себя; поиск идёт по всем группам
  const at = words ? "" : (draft.group ?? "");
  const visible = at ? byGroup.filter((g) => g.id === at) : byGroup;
  const server = plan.choices.some((c) => !c.option);
  const camNote = !plan.ready
    ? t("det.wz.reading")
    : plan.choices.some((c) => c.option)
      ? ""
      : t(draft.camera ? "det.wz.builtinNoneOne" : "det.wz.builtinNone");
  const nav = (id: GroupId | "", text: string, n: number) => (
    <button
      key={id}
      type="button"
      className={at === id ? "dc-gn on" : "dc-gn"}
      aria-pressed={at === id}
      onClick={() => editWizard(() => ({ group: id }))}
    >
      <span>{text}</span>
      <span className="dc-g-n">{n}</span>
    </button>
  );
  return (
    <section className="cp-col">
      {plan.choices.length >= LONG && (
        <input
          type="text"
          className="rl-tpl-q"
          value={query}
          placeholder={t("det.wz.find")}
          aria-label={t("det.wz.findLabel")}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <SubKindNote query={query} shown={byGroup.flatMap((g) => g.found.map((l) => l.choice.name))} />
      {!shown && <p className="sub rl-tpl-none">{t("common.nothing")}</p>}
      <div className="dc-gwrap" ref={wrap} style={tall ? { minBlockSize: tall } : undefined}>
        <nav className="dc-gnav" aria-label={t("det.wz.groups")}>
          {nav("", t("det.wz.allKinds"), shown)}
          {byGroup.map((g) => nav(g.id, title(g.id), g.found.length))}
        </nav>
        <div className="cp-scroll dc-glist">
          {visible.map(({ id, found }) => (
            <div className="dc-grp dc-g" key={id}>
              <div className="dc-sec">
                {title(id)} <span className="dc-g-n">{found.length}</span>
                {id === "onCam" && <small>{t("det.wz.grp.onCamAbout")}</small>}
                {id === "pm" && <small>{t("det.pm.about")}</small>}
              </div>
              {found.map((l) => (
                <Row key={l.choice.key} {...l} on={l.choice.key === draft.choice} onPick={pick} />
              ))}
            </div>
          ))}
          {!words && !at && !server && <p className="sub dc-g-note">{t("det.wz.serverNone")}</p>}
          {!words && !at && camNote && <p className="sub dc-g-note">{camNote}</p>}
        </div>
      </div>
      <Options draft={draft} plan={plan} />
    </section>
  );
}

interface Line {
  choice: Choice;
  about: string;
  why: string;
  go?: Unit;
}
interface RowProps {
  choice: Choice;
  on: boolean;
  why?: string;
  about: string;
  /** Детектор, который мешает: кнопка открывает его */
  go?: Unit;
  onPick: (choice: Choice) => void;
}
// Недоступная строка пишет причину под именем, а не только в подсказке
function Row({ choice, on, why = "", about, go, onPick }: RowProps) {
  const t = useT();
  const nav = useNav((s) => s.go);
  const small = why || about;
  const inner = (
    <>
      <input type="radio" name="detChoice" checked={on} disabled={!!why} onChange={() => onPick(choice)} />
      <span className="cp-det-nm">
        {choice.name}
        {small && <small>{small}</small>}
      </span>
    </>
  );
  if (why && go) {
    const open = t("det.wz.open", { name: go.name });
    // Кнопка — рядом с подписью, а не внутри неё: кнопка в <label> входит в имя радиокнопки
    return (
      <div className="cp-det dc-off" title={why}>
        <label className="cp-det-l">{inner}</label>
        <Button
          small
          className="dc-go"
          title={open}
          onClick={() => {
            closeWizard();
            nav({ app: "hw", node: go.uid, tab: "gen" }, { link: true });
          }}
        >
          {open}
        </Button>
      </div>
    );
  }
  return (
    <label className={why ? "cp-det dc-off" : "cp-det"} title={why || undefined}>
      {inner}
    </label>
  );
}

/** Под столбцами видов: поток камеры и повтор. */
function Options({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const id = useId();
  const { choice, streams, ask } = plan;
  if (!choice || !plan.ready) return null;
  const locked = draft.camera ? plan.cameras[0] : undefined;
  const shown = plan.againShown(choice);
  const max = plan.againMax(choice);
  // На одной камере новый поток мог дать «уже есть»: повтор включается сам; выключенный человеком не включаем
  const setStream = (stream: number) =>
    editWizard((d) => ({
      stream,
      ...(locked && !d.again && !d.againOff && plan.same(choice, locked, false, stream) > 0 && { again: true }),
    }));
  const stream = choice.option ? (
    <p className="sub dc-wo-note">{t("det.wz.streamBuiltin")}</p>
  ) : (
    streams.length > 0 && (
      <div className="dc-wo-f">
        <label htmlFor={`${id}s`}>{t("det.wz.stream")}</label>
        <select id={`${id}s`} value={ask.stream} onChange={(e) => setStream(Number(e.target.value))}>
          {streams.map((s, i) => (
            <option key={s.id} value={i}>
              {s.name || s.id}
            </option>
          ))}
        </select>
        <small className="sub cs-hint">{t("det.wz.streamHint")}</small>
      </div>
    )
  );
  if (!stream && !shown) return null;
  return (
    <div className="dc-wo">
      {stream}
      {shown && (
        <div className="dc-wo-sw">
          <div className="ln ln-sw">
            <div id={`${id}a`}>{t("det.wz.again")}</div>
            <Switch
              on={!!draft.again}
              labelId={`${id}a`}
              onChange={() => editWizard((d) => ({ again: !d.again, againOff: !!d.again }))}
            />
          </div>
          <small className="sub cs-hint">{max ? t("det.wz.againMax", { n: max }) : t("det.wz.againAny")}</small>
        </div>
      )}
    </div>
  );
}
