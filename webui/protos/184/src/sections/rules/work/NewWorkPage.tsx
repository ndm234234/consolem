import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import type { RuleContent, Unit, UnitKind } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { meQuery } from "../../../core/kinds/queries";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { nav } from "../../../core/nav/nav";
import { pageOption, pagePlace, type NewWorkKind, type Page } from "../../../core/nav/rulesPage";
import { asFields, defaults, solve } from "../../../form/schema";
import { useFieldText } from "../../../form/useFieldText";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { toast } from "../../../ui/toasts";
import { RuleFoot } from "../editor/RuleFoot";
import { useExample } from "../editor/useExample";
import { contentOf, draftRule, emptyRule } from "../model";
import { PageHead, SwitchLine } from "../parts";
import { ruleServersQuery, serverIn } from "../homeServer";
import { Problems } from "../Problems";
import { useLists } from "../queries";
import { useProblems } from "../ruleIssue";
import { useRuleActions } from "../useRuleActions";
import { UndoContext } from "../Undo";
import { useSteps } from "../useSteps";
import { dropDraft, useView, view, type NewWork } from "../view";
import { useRuleWords } from "../words";
import { InstallButton } from "./InstallButton";
import { useScenarios } from "./objects";
import { takesPack } from "./packages";
import { useFlowSection } from "./useFlowSection";
import { defaultTaskParamsSchema, useWorkForm, useWorkStart } from "./useWorkForm";
import "./flow.css";

// Новый сценарий и копия создаются включёнными: у сценариев нет автозапуска по событиям
const INITIAL_STATE = { enabled: true, logOnly: false, logOnlySince: null };

/** Новый сценарий или новое задание: черновик, на сервере появится по «Применить». from — что копируют. */
export function NewWorkPage({ what, from, gone }: { what: NewWorkKind; from: string; gone: ReactNode }) {
  const t = useT();
  const { rules, loading } = useLists();
  const scenarios = useScenarios();
  const { kinds, units, domainId } = useWorkStart(what);
  const option = pageOption({ type: "newWork", what, from });
  const edited = useView((s) => (s.newWork?.option === option ? s.newWork : null));
  if (!kinds.length) return gone;
  if (!units || loading) return <div className="sc" aria-busy="true" />;
  // Сценарий называют по правилу с ходом, а без хода — по объекту
  const source = (what === "scenario" ? scenarios.of(from) : undefined) ?? units.find((u) => u.uid === from);
  const flow = what === "scenario" ? rules.find((r) => r.id === from) : undefined;
  // Источник удалили: правленой копии он уже не нужен, а нетронутую показать не из чего
  if (from && !source && !flow)
    return edited ? (
      <Form what={what} first={edited} kinds={kinds} units={units} />
    ) : (
      <Lost option={option}>{gone}</Lost>
    );
  const kind = kinds.find((k) => k.kind === source?.kind) ?? kinds[0];
  if (!kind) return gone;
  const schema = asFields(kind.schema);
  // И то, что форма не рисует: словарь, список объектов. Пропал бы — копия работала бы иначе
  const copied = Object.entries(solve(schema, source?.properties ?? {}).properties ?? {}).flatMap(([name, p]) => {
    const value = source?.properties[name];
    return p.readOnly || p["x-future"] || value === undefined ? [] : [[name, value] as const];
  });
  const name = source?.name ?? flow?.name;
  const defaultScenarioLaunchSchema = {
    type: "object",
    additionalProperties: true,
    required: ["request"],
    properties: {
      request: {
        type: "string",
        title: t("agt.work.defaultRequestField"),
      },
    },
  };
  const first: NewWork = {
    option,
    kind: kind.kind,
    domainId: source?.domainId ?? domainId,
    name: name === undefined ? "" : t("rules.copyName", { name }),
    // Код у каждого свой: копия его не берёт
    properties: {
      ...defaults(schema),
      ...Object.fromEntries(copied),
      ...(what === "scenario" && !source && !flow ? { paramsSchema: defaultScenarioLaunchSchema } : {}),
      ...(what === "task" && !source && schema.properties?.["paramsSchema"]
        ? { paramsSchema: defaultTaskParamsSchema(t) }
        : {}),
      code: "",
      scenarioId: undefined,
    },
    secrets: Object.keys(source?.secrets ?? {}),
    content:
      what === "task" ? null : { ...(flow ? contentOf(flow) : emptyRule("work", "")), ...INITIAL_STATE, owner: "" },
  };
  return <Form what={what} first={first} kinds={kinds} units={units} />;
}

/** Копировать больше нечего: и черновика копии больше нет. */
function Lost({ option, children }: { option: string; children: ReactNode }) {
  useEffect(() => {
    if (view.getState().draft?.option === option) dropDraft();
  }, [option]);
  return children;
}

interface Props {
  what: NewWorkKind;
  first: NewWork;
  kinds: readonly UnitKind[];
  /** Что уже есть: код у каждого свой */
  units: readonly Unit[];
}
function Form({ what, first: given, kinds, units }: Props) {
  const t = useT();
  const fieldText = useFieldText();
  const system = useSystem();
  const { rules } = useLists();
  const me = useQuery(meQuery).data?.login ?? "";
  const servers = useQuery(ruleServersQuery).data;
  const [first] = useState(given);
  const [at] = useState(() => new Date().toISOString());
  // Черновик ждёт, пока смотрят другие страницы
  const work = useView((s) => (s.newWork?.option === first.option ? s.newWork : null)) ?? first;
  const isScenario = what === "scenario";
  const form = useWorkForm({
    what,
    work,
    kinds,
    units,
    onEdit: (next) => view.setState({ newWork: { ...work, ...next } }),
  });
  const name = work.name.trim();
  const title = name || t(isScenario ? "work.new.scenario" : "work.new.task");
  const edited = work.content ?? emptyRule("work", "");
  const words = useRuleWords([edited]);
  const content: RuleContent = {
    ...edited,
    name: title,
    owner: edited.owner || me,
    // Домен правила — тот, что выбрали сценарию
    serverId: serverIn(work.domainId, servers, edited.serverId),
  };
  const check = useProblems(words, [content]);
  const bare = !content.steps.length;
  const problems = isScenario && !bare ? check.of(content, null) : [];
  const rule = draftRule(content, me, at);
  const putContent = (next: RuleContent) => {
    form.clear();
    view.setState({ newWork: { ...work, content: next } });
  };
  const steps = useSteps(first.option, { content: edited }, (moment) => putContent(moment.content));
  const setContent = (next: RuleContent) => {
    const own = { ...next, serverId: edited.serverId };
    steps.note({ content: own });
    putContent(own);
  };

  const { undoCreate } = useRuleActions();
  const [plan, setPlan] = useState(false);

  const draft = JSON.stringify(isScenario ? { rule } : { task: title });
  useEffect(() => {
    view.setState({ draft: { id: null, option: first.option, ...(JSON.parse(draft) as object) } });
  }, [draft, first.option]);

  const back = (): Page => {
    const [, , from = ""] = first.option.split("|");
    if (units.some((u) => u.uid === from)) return { type: isScenario ? "scenario" : "task", id: from };
    if (rules.some((r) => r.id === from)) return { type: "rule", id: from };
    return { type: isScenario ? "overview" : "tasks" };
  };
  const drop = () => {
    dropDraft();
    nav.getState().go(pagePlace(back()));
  };
  const submit = async () => {
    const made = await form.run(form.item, isScenario ? { ...content, name } : null);
    setPlan(false);
    if (!made) return;
    dropDraft();
    nav.getState().go(pagePlace({ type: isScenario ? "rule" : "task", id: made.id }));
    toast(t(isScenario ? "work.created" : "work.createdTask", { name }), {
      label: t("common.undo"),
      run: () => void undoCreate(made.id),
    });
  };

  const { blocks } = form;
  const fields = asFields(kinds.find((k) => k.kind === work.kind)?.schema).properties ?? {};
  // Ввели заново — говорить не о чем
  const secrets = work.secrets
    .filter((key) => fields[key] && !work.properties[key])
    .map((key) => `«${fieldText.label(key, fields[key] ?? {})}»`);
  const example = useExample(null, content, words);
  const flow = useFlowSection({
    content,
    rule,
    words,
    selfId: null,
    example,
    error: form.error?.text ?? "",
    onChange: setContent,
  });
  return (
    <UndoContext value={steps}>
      <PageHead
        under={t(isScenario ? "rules.group.work" : "rules.work.tasks")}
        title={
          <span className="rl-h1" title={title}>
            <span className="rl-ic">
              <Icon name={!isScenario ? "puzzle" : content.enabled ? "circle-play" : "circle-pause"} size={14} />
            </span>{" "}
            {title}
          </span>
        }
        sub={t(isScenario ? "work.new.scenarioSub" : "work.new.taskSub")}
      />
      <div className="sc">
        <Problems list={problems} note={undefined} />
        <Sections
          page={isScenario ? "work.scenario" : "work.task"}
          items={[
            {
              id: isScenario ? "main" : "what",
              title: t(isScenario ? "work.scenario" : "work.what"),
              ...(takesPack(system, work.kind) && { actions: <InstallButton /> }),
              body: (
                <>
                  {isScenario && (
                    <SwitchLine
                      label={t("work.enabled")}
                      hint={t(content.enabled ? "work.enabledHint" : "work.offHint")}
                      on={content.enabled}
                      onChange={(on) => setContent({ ...content, enabled: on })}
                    />
                  )}
                  {form.fields}
                </>
              ),
            },
            ...(isScenario ? [flow] : []),
            ...form.groups,
            ...(form.launch ? [form.launch] : []),
          ]}
        />
      </div>
      <RuleFoot
        was={{ ...emptyRule("work", title), owner: content.owner, serverId: content.serverId }}
        content={content}
        words={words}
        problems={problems}
        crosses={check.crosses(content)}
        open={plan}
        onOpen={setPlan}
        onReset={drop}
        onApply={submit}
        creating
        object={{
          name: title,
          changes: form.changes,
          blocks: [...blocks.fields, ...(isScenario && bare ? [t("work.need.flow")] : []), ...blocks.launch],
          created: t(isScenario ? "work.willCreate" : "work.willCreateTask", { name: title }),
          note: [
            t(!isScenario ? "work.plan.newTask" : content.enabled ? "work.plan.newOn" : "work.plan.newOff"),
            ...(secrets.length ? [t("work.plan.secrets", { list: secrets.join(", ") })] : []),
          ].join(" "),
        }}
      />
    </UndoContext>
  );
}
