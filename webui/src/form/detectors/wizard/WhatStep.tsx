import { useId, useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { SubKindNote } from "../SubKindNote";
import { useNav } from "../../../core/nav/nav";
import { Button } from "../../../ui/Button";
import { Switch } from "../../Field";
import { closeWizard, editWizard, type WizardDraft } from "./draft";
import { limitOf, type Choice } from "./plan";
import type { WizardPlan } from "./usePlan";

const ANALYTICS = ["meta", "faceTV", "faceVA", "faceVL"] as const;
const LONG = 8;
const models = (list: readonly string[]) =>
  list.slice(0, 2).join(", ") + (list.length > 2 ? ` +${list.length - 2}` : "");

/** Шаг «Что создать»: один вид детектора. */
export function WhatStep({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const locked = draft.camera ? plan.cameras[0] : undefined;
  const words = query.trim().toLocaleLowerCase();
  const found = plan.choices.filter((c) => c.name.toLocaleLowerCase().includes(words));
  // На одной камере вид, который уже есть, значит «ещё один»: повтор включается сам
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
  const about = (c: Choice) => {
    if (c.option)
      return draft.camera
        ? have(c)
        : [t("det.wz.able", { n: c.cameras }), models(c.models)].filter(Boolean).join(" · ");
    if (c.values["analyticsKind"] === undefined) return have(c);
    const own = ANALYTICS.find((k) => k === c.values["analyticsKind"]);
    const events = plan.eventsOf(c).map((e) => e.label);
    const kind = own
      ? t(`det.wz.about.${own}`)
      : events.length
        ? t("det.wz.events", { names: events.join(", ") })
        : t("det.wz.eventsNone");
    return [have(c), kind].filter(Boolean).join(" · ");
  };
  const row = (choice: Choice) => {
    if (!locked)
      return (
        <Row key={choice.key} choice={choice} on={choice.key === draft.choice} about={about(choice)} onPick={pick} />
      );
    // Вид с пределом больше одного выбирается, даже если он уже есть: повтор включают на этом же шаге
    const clash = plan.clash(choice, locked);
    const refusal = plan.refusal(choice, locked, limitOf(choice, locked) !== 1);
    const why = clash?.text ?? plan.why(choice, locked, limitOf(choice, locked) !== 1);
    const unit = clash?.unit ?? (refusal && "unit" in refusal ? refusal.unit : undefined);
    return (
      <Row
        key={choice.key}
        choice={choice}
        on={choice.key === draft.choice}
        why={why}
        about={about(choice)}
        onPick={pick}
        {...(unit && { go: unit })}
      />
    );
  };
  const builtin = found.filter((c) => c.option);
  const profileM = builtin.filter((c) => c.option?.profileM);
  const column = (list: Choice[], title: string, note: string, empty: string, more?: Choice[]) =>
    (list.length > 0 || !!more?.length || !words) && (
      <div>
        <div className="dc-sec">
          {title}
          <small>{note}</small>
        </div>
        {list.map(row)}
        {more && more.length > 0 && (
          <div className="dc-grp">
            <div className="dc-sec">
              {t("det.wz.profileM")}
              <small>{t("det.pm.about")}</small>
            </div>
            {more.map(row)}
          </div>
        )}
        {!list.length && !more?.length && <p className="sub">{plan.ready ? empty : t("det.wz.reading")}</p>}
      </div>
    );
  return (
    <section className="cp-col">
      {plan.choices.length >= LONG && (
        <input
          type="text"
          className="rl-tpl-q"
          value={query}
          placeholder={t("det.wz.find")}
          aria-label={t("det.wz.find")}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <SubKindNote query={query} shown={found.map((c) => c.name)} />
      {!found.length && words && <p className="sub">{t("common.nothing")}</p>}
      <div className="cp-scroll dc-what2">
        {column(
          found.filter((c) => !c.option),
          t("det.wz.server"),
          t("det.wz.serverAbout"),
          t("det.wz.serverNone"),
        )}
        {column(
          builtin.filter((c) => !c.option?.profileM),
          t("det.wz.builtin"),
          t(draft.camera ? "det.wz.builtinOne" : "det.wz.builtinMany"),
          t(draft.camera ? "det.wz.builtinNoneOne" : "det.wz.builtinNone"),
          profileM,
        )}
      </div>
      <Options draft={draft} plan={plan} />
    </section>
  );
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
