import { useState } from "react";
import { useT } from "../core/i18n/I18n";
import type { AssistPlanItem, AssistRuleEdit } from "../core/api/gen/contract.schemas";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { useTreeFilter } from "../tree/filter";
import { Button } from "../ui/Button";
import { Confirm } from "../ui/Confirm";
import { closePlans, current, lastRequest, type Chat, type Plan } from "./chat";
import { useUnapplied } from "./planEdits";
import { isTaken, useInSelection } from "./planSelection";
import { editChat, keepChats } from "./store";
import { totalOf, useArrive } from "./useArrive";
import { useApplyRules, useEditName } from "./useRulesPlan";
import { switchMode, useTurn } from "./useTurn";

interface Props {
  chat: Chat;
  onSend: () => void;
  onPlan: () => void;
}
/** Кнопки под просьбой: что сделать с ответом ассистента. */
export function FootActions({ chat, onSend, onPlan }: Props) {
  const t = useT();
  const { can } = useSystem();
  const send = useTurn();
  const arrive = useArrive();
  const { id, turn } = chat;
  if (turn)
    return (
      <>
        <Button small onClick={() => turn.abort.abort()}>
          {t("asst.cancel")}
        </Button>
        <Button small primary disabled>
          {t("asst.send")}
        </Button>
      </>
    );
  const plan = current(chat, "plan")?.plan;
  const order = plan?.order;
  const failed = current(chat, "result")?.rows.some((r) => !r.ok);
  const request = lastRequest(chat);
  const toStub = () => {
    switchMode(id, { stub: true });
    void send(id, request);
  };
  const refine = (primary: boolean) => (
    <Button small primary={primary} disabled={chat.saving} onClick={onSend}>
      {t("asst.refine")}
    </Button>
  );
  return (
    <>
      {chat.down && (
        <Button small onClick={toStub}>
          {t("asst.svc.toStub")}
        </Button>
      )}
      <FoundButtons chat={chat} />
      {(failed || (chat.lost && request)) && (
        <Button small onClick={() => void send(id, request, true)}>
          {t("asst.again")}
        </Button>
      )}
      {plan?.items ? (
        <>
          <PlanButton plan={plan} items={plan.items} onPlan={onPlan} />
          {refine(true)}
        </>
      ) : plan && order ? (
        <>
          <Decline id={id} />
          {refine(false)}
          {can("createExport") && (
            <Button small primary onClick={() => void arrive.openOrder(plan)}>
              {t("asst.order.open")}
            </Button>
          )}
        </>
      ) : plan?.rules ? (
        <>
          <Decline id={id} />
          {refine(false)}
          <ApplyRules chat={chat} planId={plan.id} rules={plan.rules} />
        </>
      ) : (
        <Button small primary onClick={onSend}>
          {t("asst.send")}
        </Button>
      )}
    </>
  );
}

function Decline({ id }: { id: string }) {
  const t = useT();
  const nameOf = useEditName();
  const decline = () => {
    editChat(id, (c) => ({ entries: closePlans(c.entries, nameOf) }));
    keepChats();
  };
  return (
    <Button small onClick={decline}>
      {t("asst.decline")}
    </Button>
  );
}

interface RulesProps {
  chat: Chat;
  planId: string;
  rules: readonly AssistRuleEdit[];
}
function ApplyRules({ chat, planId, rules }: RulesProps) {
  const t = useT();
  const { can } = useSystem();
  const apply = useApplyRules();
  const allowed = rules.every((e) =>
    can(e.op === "update" ? "putRule" : e.table === "schedules" ? "createSchedule" : "createRule"),
  );
  if (!allowed) return null;
  return (
    <Button small primary busy={chat.saving} onClick={() => void apply(chat.id, planId, rules)}>
      {t("asst.apply")}
    </Button>
  );
}

function FoundButtons({ chat }: { chat: Chat }) {
  const t = useT();
  const arrive = useArrive();
  const picked = useTreeFilter((s) => s.picked?.id);
  const inTree = useNav((s) => s.place.app === "hw");
  const found = current(chat, "found")?.found;
  if (!found) return null;
  return (
    <>
      {!(inTree && picked === found.id) && (
        <Button small onClick={() => arrive.showFound(found)}>
          {t("asst.found.show")}
        </Button>
      )}
      <Button small disabled={!totalOf(found)} onClick={() => void arrive.selectFound(found)}>
        {t("asst.found.select")}
      </Button>
    </>
  );
}

interface PlanButtonProps {
  plan: Plan;
  items: readonly AssistPlanItem[];
  onPlan: () => void;
}
/** План настройки: положить в черновик, потом — показать план черновика. */
function PlanButton({ plan, items, onPlan }: PlanButtonProps) {
  const t = useT();
  const arrive = useArrive();
  const drafted = useUnapplied(items);
  const inSelection = useInSelection(items);
  const [asking, setAsking] = useState(false);
  const open = () => void arrive.openPlan(plan);
  if (inSelection) return null;
  return (
    <>
      <Button small onClick={drafted ? onPlan : () => (isTaken(items) ? setAsking(true) : open())}>
        {t(drafted ? "asst.plan.show" : "asst.plan.open")}
      </Button>
      {asking && (
        <Confirm
          title={t("asst.plan.replace")}
          action={t("asst.plan.replaceDo")}
          onConfirm={open}
          onClose={() => setAsking(false)}
        >
          {t("asst.plan.replaceText")}
        </Confirm>
      )}
    </>
  );
}
