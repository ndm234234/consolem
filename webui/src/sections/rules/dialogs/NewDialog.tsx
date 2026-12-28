import { fitRule } from "../../../core/ruleContent";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { useT } from "../../../core/i18n/I18n";
import { referenceQuery } from "../../../core/kinds/queries";
import { unitQuery } from "../../../core/units/queries";
import { nav, useNav } from "../../../core/nav/nav";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Dock } from "../../../ui/Dock";
import { WizardWindow } from "../../../ui/WizardWindow";
import type { RuleContent, RuleStep } from "../../../core/api/gen/contract.schemas";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { RuleSeed } from "../../../core/nav/newRule";
import { seedOf, type NewStart } from "../../../core/nav/rulesPage";
import { emptyRule, isUnitStep } from "../model";
import { useReference } from "../queries";
import { Preview } from "../scheme/Preview";
import {
  COPIES,
  edgeSeed,
  forUnit,
  MONDAY,
  seedInto,
  startWith,
  useTemplates,
  withSource,
  type SeedNote,
} from "../templates";
import { useRuleWords } from "../words";
import { askDraft, editNewRule, lastPlace, openDialog, usePage, useView, view, type NewRule } from "../view";
import { Option } from "./Options";

const FIND_FROM = 8;
const STEPS = ["start", "template"] as const;

export function useNewRule() {
  const { data: reference } = useQuery(referenceQuery);
  const draft = useView((s) => s.newRule);
  const starts = (["event", "schedule", "manual"] as const).filter((s) => reference?.ruleStarts.includes(s));
  const first = starts[0] ?? "event";
  const now: NewRule = { step: "start", start: first, template: "", q: "", seed: null, ...draft };
  // С объектом из карточки начато сразу
  const started = now.seed !== null || now.step !== "start" || now.template !== "" || now.start !== first;
  return { starts, now, started };
}

const hide = () => view.setState({ dialog: null, newHidden: true });
const stop = () => view.setState({ newRule: {}, dialog: null });
/** Отменили: туда, откуда пришли за правилом. */
function cancel() {
  const { newRule, dialog } = view.getState();
  stop();
  if (newRule.seed?.back && dialog?.type === "new") nav.getState().go(newRule.seed.back, { link: true });
}

/** Действия объекта: их правило берёт при любом запуске. */
const ACTS = ["output", "record", "unit"];

/**
 * Правило с событием или действием объекта и что консоль с ними сделает:
 * ««Дверь» подставлено в событие 1», «… добавлено как 2-е».
 */
function useSeedNotes(
  seed: RuleSeed | null,
  start: NewStart,
  template: Partial<RuleContent> | undefined,
  /** Шаблон репликации, с которым пришли со встроенного хранилища */
  edge: Partial<RuleContent> | undefined,
) {
  const t = useT();
  const { kinds, ruleField } = useSystem();
  const { data: object } = useQuery({
    ...unitQuery(seed?.unit ?? ""),
    enabled: !!seed?.unit && !seed.unit.includes(","),
  });
  const base = fitRule({ ...emptyRule(start, ""), ...template, start }, ruleField);
  const seeded = seed?.unit
    ? seed.from
      ? startWith(seed.from, kinds, seed.unit, start, seed.match)
      : edge && edgeSeed(edge, seed.unit)
    : undefined;
  const { content, notes } = seeded ? seedInto(base, seeded, kinds) : { content: base, notes: [] };
  const words = useRuleWords([content]);
  if (!seed?.from && !(seeded && edge)) return { content, text: "" };
  // Действие реле называет и выход из записи реле, как в старой; в правило номер не идёт
  const channel = object?.properties["channel"];
  const withPort = (s: RuleStep): RuleStep =>
    isUnitStep(s) && s.action === "output" && typeof channel === "number"
      ? { ...s, params: { ...s.params, port: channel } }
      : s;
  const event = seed?.from ? !ACTS.includes(seed.from) : !!seeded?.triggers?.length;
  // Камеры хранилища называет цель пункта, объект карточки — его имя
  const nameOf = (x: SeedNote) => {
    if (seed?.from) return object?.name ?? "";
    const target = x.what === "event" ? x.item.target : isUnitStep(x.item) ? x.item.target : null;
    return words.target(target, null);
  };
  const said = [
    ...notes.map((x) =>
      x.put
        ? t(`rules.seed.put.${x.what}`, { name: nameOf(x), n: x.n })
        : t(`rules.seed.added.${x.what}`, {
            n: x.n,
            label: x.what === "event" ? words.trigger(x.item) : words.step(withPort(x.item)),
          }),
    ),
    ...(event && start !== "event" ? [t("rules.seed.noEvent")] : []),
  ].join("; ");
  return { content, text: said };
}

/** «Новое правило»: как запускается, потом — с нуля или по шаблону. Закрытое окно помнит выбранное. */
function NewDialog({ onCancel }: { onCancel: () => void }) {
  const t = useT();
  const repeats = useReference()?.ruleFeatures?.includes("every") ?? false;
  const { ruleField } = useSystem();
  const { open } = usePage();
  const { starts, now, started } = useNewRule();
  const { step, start, template, q, seed } = now;
  const templates = useTemplates();
  const all = templates.filter((x) => x.start === start);
  const has = (x: { name: string; sub: string }) => `${x.name} ${x.sub}`.toLowerCase().includes(q.trim().toLowerCase());
  const shown = all.filter(has);
  // Событие объекта — только правилу по событию; действие (реле, запись) — любому
  const own = seed?.from ? seedOf(seed) : "";
  const fits = seed !== null && (start === seed.start || ACTS.includes(seed.from ?? ""));
  // Хранилище-источник: пришли с шаблоном копий
  // Хранилище-источник или встроенное хранилище: пришли с шаблоном
  const edge = seed?.note === "rules.seed.edge" && seed.template ? seed.template : "";
  const copy = seed?.unit && seed.template && (COPIES.includes(seed.template) || edge) ? seed.template : "";
  const { data: object } = useQuery({ ...unitQuery(copy ? (seed?.unit ?? "") : ""), enabled: !!copy });
  const create = () => {
    hide();
    askDraft(() => {
      stop();
      view.setState((s) => ({ newRun: s.newRun + 1 }));
      const unit = seed && (template || fits) ? seed.unit : undefined;
      // С хранилища пришли с одним шаблоном, а выбран другой: источник уходит в правило отдельно
      const pull = unit && copy && template !== copy ? copy : "";
      const from = pull ? `${template}+${pull}` : template;
      // Событие или действие объекта встаёт в правило на его странице: в шаблон или в пустое
      open({ type: "new", start, from, ...(unit && { unit, ...(own && { seed: own }) }) });
    });
  };
  // Шаблон с тем же шагом, что у пришедшего из хранилища: консоль называет источник.
  // Другой шаблон или «С нуля» — шаг источника встаёт в правило, консоль говорит, каким по счёту
  const named = seed?.note === "rules.seed.source" && COPIES.includes(template);
  const source = copy ? templates.find((x) => x.id === copy) : undefined;
  const base = { ...emptyRule(start, ""), ...all.find((x) => x.id === template)?.content };
  const preview = source && seed?.unit && !named && !edge ? withSource(base, source.content, seed.unit) : null;
  const words = useRuleWords(preview ? [preview] : []);
  const added = preview?.steps.length === base.steps.length + 1 ? preview.steps.at(-1) : undefined;
  const picked = all.find((x) => x.id === template);
  const templateName = picked?.name ?? t("rules.new.blank");
  const seeded = useSeedNotes(
    seed,
    start,
    all.find((x) => x.id === template)?.content,
    source && edge ? source.content : undefined,
  );
  // «С нуля» — не пустое, когда консоль ставит событие или действие объекта: подпись говорит, что осталось выбрать
  const blank = useSeedNotes(seed, start, undefined, source && edge ? source.content : undefined).content;
  const given = {
    event: fits && blank.triggers.length > 0,
    action: fits && (blank.steps.length > 0 || (!!source && !edge)),
  };
  const blankSub = given.event
    ? t(given.action ? "rules.new.blank.both" : "rules.new.blank.event")
    : t(`rules.new.blank.${given.action ? "action" : "empty"}.${start}`);
  // Объект без своего события правилу с другим запуском не подходит: консоль его не берёт
  const note =
    seed?.note &&
    (fits || template || own
      ? t(named ? "rules.seed.sourceNamed" : seed.note, { name: object?.name ?? "" })
      : t("rules.seed.noEvent"));
  const said =
    preview && added && (fits || template)
      ? t("rules.seed.sourceAdded", { step: words.stepBare(added, undefined, preview), n: preview.steps.length })
      : [note, seeded.text].filter(Boolean).join(" ");
  const isLast = step === "template";
  // Пришли из хранилища с этим же шаблоном: источник встаёт в его шаг
  const made = preview ?? (copy && template === copy ? forUnit(seeded.content, seed?.unit) : seeded.content);
  const shape = { ...made, runAt: made.runAt && !picked?.content.runAt ? MONDAY : made.runAt };
  return (
    <WizardWindow
      title={t("rules.new")}
      steps={STEPS.map((id) => ({ id, label: t(`rules.new.${id}`), reach: true }))}
      current={step}
      onStep={(id) => editNewRule({ step: id === "start" ? "start" : "template" })}
      className={isLast ? "wz-l wz-rule" : "wz-m wz-rule"}
      closeLabel={t("rules.new.close")}
      onClose={started ? hide : onCancel}
      foot={
        <>
          <Button onClick={onCancel}>{t("common.cancel")}</Button>
          <span className="tfoot-gap" />
          <span className="dc-sum">
            {[t(`rules.start.${start}`), isLast && templateName].filter(Boolean).join(" · ")}
          </span>
          {isLast && (
            // Пришли из карточки за шаблоном: «Назад» возвращает туда, как «Отмена»
            <Button onClick={seed?.back ? onCancel : () => editNewRule({ step: "start" })}>{t("common.back")}</Button>
          )}
          <Button primary onClick={isLast ? create : () => editNewRule({ step: "template" })}>
            {t(isLast ? "rules.new.create" : "rules.new.next")}
          </Button>
        </>
      }
    >
      <section className="cp-col">
        <div className="cp-scroll wz-scroll">
          {said && <div className="nt">{said}</div>}
          {isLast ? (
            <>
              <div className="rch-two">
                <div>
                  {all.length >= FIND_FROM && (
                    <input
                      type="text"
                      className="rl-tpl-q"
                      placeholder={t("rules.new.find")}
                      aria-label={t("rules.new.find")}
                      autoComplete="off"
                      value={q}
                      onChange={(e) => editNewRule({ q: e.target.value })}
                    />
                  )}
                  <div className="rl-opts rl-opts-2" role="radiogroup" aria-label={t("rules.new.template")}>
                    <Option
                      name="template"
                      on={template === ""}
                      title={t("rules.new.blank")}
                      sub={blankSub}
                      onPick={() => editNewRule({ template: "" })}
                    />
                    {shown.map((x, i) => (
                      <Fragment key={x.id}>
                        {x.group && x.group !== shown[i - 1]?.group && (
                          <div className="rl-tpl-g">{t(`rules.tplGroup.${x.group}`)}</div>
                        )}
                        <Option
                          name="template"
                          on={template === x.id}
                          title={x.name}
                          sub={x.sub}
                          onPick={() => editNewRule({ template: x.id })}
                        />
                      </Fragment>
                    ))}
                    {!shown.length && q.trim() && <p className="sub rl-tpl-none">{t("common.nothing")}</p>}
                  </div>
                </div>
                <Preview content={shape} blank={!template && !shape.triggers.length && !shape.steps.length} />
              </div>
              <p className="sub">{t(ruleField("logOnly") ? "rules.new.hint" : "rules.new.hint.noWatch")}</p>
            </>
          ) : (
            <div className="rl-opts" role="radiogroup" aria-label={t("rules.new.start")}>
              {starts.map((s) => (
                <Option
                  key={s}
                  name="start"
                  on={s === start}
                  title={t(`rules.start.${s}`)}
                  sub={t(s === "schedule" && repeats ? "rules.start.schedule.every" : `rules.start.${s}.sub`)}
                  onPick={() => editNewRule({ start: s, template: "", q: "" })}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </WizardWindow>
  );
}

/** «Новое правило»: окно, а закрытое незаконченным — строка внизу любого раздела. */
export function NewRuleWizard() {
  const t = useT();
  const open = useView((s) => s.dialog?.type === "new");
  const flash = useView((s) => s.newHidden);
  const { now, started } = useNewRule();
  const go = useNav((s) => s.go);
  const [dropping, setDropping] = useState(false);
  // С хранилища выбран только шаблон: та же кнопка вернёт его, спрашивать не о чем
  const drop = () => (started && !(open && now.seed?.back) ? setDropping(true) : cancel());
  return (
    <>
      {open ? (
        <NewDialog onCancel={drop} />
      ) : (
        started && (
          <Dock
            title={t("rules.new")}
            note={`${t("det.wz.dockStep", {
              n: STEPS.indexOf(now.step) + 1,
              total: STEPS.length,
              step: t(`rules.new.${now.step}`),
            })} · ${t(`rules.start.${now.start}`)}`}
            resume={t("det.wz.continue")}
            drop={t("wizard.dropAction")}
            flash={flash}
            onFlashed={() => view.setState({ newHidden: false })}
            onResume={() => {
              if (nav.getState().place.app !== "rules") go(lastPlace());
              // Свёрнутое возврата не знает
              if (now.seed) editNewRule({ seed: { ...now.seed, back: undefined } });
              openDialog({ type: "new" });
            }}
            onDrop={drop}
          />
        )
      )}
      {dropping && (
        <Confirm
          title={t("wizard.drop")}
          action={t("wizard.dropAction")}
          cancel={t("access.wz.stay")}
          onConfirm={() => {
            setDropping(false);
            cancel();
          }}
          onClose={() => setDropping(false)}
        >
          {t("rules.new.lost")}
        </Confirm>
      )}
    </>
  );
}
