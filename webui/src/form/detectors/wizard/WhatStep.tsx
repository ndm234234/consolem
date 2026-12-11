import { useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { SubKindNote } from "../SubKindNote";
import { editWizard, type WizardDraft } from "./draft";
import type { Choice } from "./plan";
import type { WizardPlan } from "./usePlan";

const ANALYTICS = ["meta", "faceTV", "faceVA", "faceVL"] as const;
const LONG = 8;
const models = (list: readonly string[]) =>
  list.slice(0, 2).join(", ") + (list.length > 2 ? ` +${list.length - 2}` : "");
const pickChoice = (key: string) => editWizard((d) => (d.choice === key ? {} : { choice: key, values: {}, zones: {} }));

/** Шаг «Что создать»: один вид детектора. */
export function WhatStep({ draft, plan }: { draft: WizardDraft; plan: WizardPlan }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const locked = draft.camera ? plan.cameras[0] : undefined;
  const words = query.trim().toLocaleLowerCase();
  const found = plan.choices.filter((c) => c.name.toLocaleLowerCase().includes(words));
  const about = (c: Choice) => {
    if (c.option)
      return draft.camera ? "" : [t("det.wz.able", { n: c.cameras }), models(c.models)].filter(Boolean).join(" · ");
    if (c.values["analyticsKind"] === undefined) return "";
    const own = ANALYTICS.find((k) => k === c.values["analyticsKind"]);
    if (own) return t(`det.wz.about.${own}`);
    const events = plan.eventsOf(c).map((e) => e.label);
    return events.length ? t("det.wz.events", { names: events.join(", ") }) : t("det.wz.eventsNone");
  };
  const column = (list: Choice[], title: string, note: string, empty: string) =>
    (list.length > 0 || !words) && (
      <div>
        <div className="dc-sec">
          {title}
          <small>{note}</small>
        </div>
        {list.map((choice) => (
          <Row
            key={choice.key}
            choice={choice}
            on={choice.key === draft.choice}
            why={locked ? plan.why(choice, locked) : ""}
            about={(locked && plan.clash(choice, locked)) || about(choice)}
          />
        ))}
        {!list.length && <p className="sub">{plan.ready ? empty : t("det.wz.reading")}</p>}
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
          found.filter((c) => c.option),
          t("det.wz.builtin"),
          t(draft.camera ? "det.wz.builtinOne" : "det.wz.builtinMany"),
          t(draft.camera ? "det.wz.builtinNoneOne" : "det.wz.builtinNone"),
        )}
      </div>
    </section>
  );
}

function Row({ choice: { key, name }, on, why, about }: { choice: Choice; on: boolean; why: string; about: string }) {
  return (
    <label className={why ? "cp-det dc-off" : "cp-det"} title={why || undefined}>
      <input type="radio" name="detChoice" checked={on} disabled={!!why} onChange={() => pickChoice(key)} />
      <span className="cp-det-nm">
        {name}
        {about && <small>{about}</small>}
      </span>
    </label>
  );
}
