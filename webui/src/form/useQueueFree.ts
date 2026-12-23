import { useEffectEvent, useLayoutEffect } from "react";
import { useT } from "../core/i18n/I18n";
import { isRunning, isUnread, queue } from "../core/ops/queue";
import { toast } from "../ui/toasts";

/**
 * Очередь свободна — true. Идёт групповая операция — тост и false: вторую консоль не начинает, как старая.
 * «Ещё не закончена» — отказ до окна и плана (js/queue.js:839, js/assistant.js, bulkBusyGuard); «уже выполняется» —
 * отказ самой очереди на запуске (js/queue.js:271, startQueue).
 */
export function useQueueFree() {
  const t = useT();
  return (say: "queue.wait" | "queue.busy" = "queue.wait") => {
    const { job } = queue.getState();
    if (!isRunning(job)) return true;
    // Ждать нечего: итог возврата узнаёт человек, из отчёта
    if (isUnread(job))
      toast(t("queue.back.first"), { label: t("queue.report"), run: () => queue.setState({ open: true }) });
    else toast(t(say));
    return false;
  };
}

/**
 * Просьба открыть окно из меню дерева (useCardRequest): идёт операция — тост, просьба снята до отрисовки окна.
 * Решение — один раз, когда просьба пришла: своя операция окна его не закрывает.
 */
export function useAskedFree(asked: boolean, done: () => void): boolean {
  const free = useQueueFree();
  const check = useEffectEvent(() => {
    if (!free()) done();
  });
  useLayoutEffect(() => {
    if (asked) check();
  }, [asked]);
  return asked;
}
