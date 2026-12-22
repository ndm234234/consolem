import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { flushSync } from "react-dom";
import { disableTwoFactor, enableTwoFactor } from "../../core/api/gen/contract";
import type {
  TwoFactorDisableRequestAssignmentsItem,
  TwoFactorEnableRequestAssignmentsItem,
} from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useT } from "../../core/i18n/I18n";
import { nav, useNav } from "../../core/nav/nav";
import { toast } from "../../ui/toasts";

/**
 * Включить и выключить 2FA: сразу, мимо черновика. Ответ — итог по id пользователя.
 * Не useMutation: её кэш хранил бы ключ и код. Ключ живёт только в состоянии открытого окна.
 */
export function useTwoFactorCommands() {
  const client = useQueryClient();
  const run = async (ask: () => Promise<{ results: { userId: string; result: string }[] }>) => {
    try {
      const { results } = await ask();
      return new Map(results.map((x) => [x.userId, x.result]));
    } finally {
      // И после отказа: ответ мог не дойти, а сервер — выполнить команду
      void client.invalidateQueries({ queryKey: ["access"] });
    }
  };
  return {
    enable: (assignments: TwoFactorEnableRequestAssignmentsItem[]) => run(() => enableTwoFactor({ assignments })),
    disable: (assignments: TwoFactorDisableRequestAssignmentsItem[]) => run(() => disableTwoFactor({ assignments })),
  };
}

/** Ответа нет или 5xx: выполнил ли сервер команду, неизвестно. */
export const isLost = (e: unknown) => !(e instanceof ApiError) || e.status === 0 || e.status >= 500;

/**
 * Консоль, открытая по HTTP не с этого компьютера, буфера обмена не имеет, а ключ виден один раз.
 * Поэтому второй способ — команда «копировать» самого браузера.
 */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const put: string[] = [];
    const onCopy = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;
      e.clipboardData.setData("text/plain", text);
      e.preventDefault();
      put.push(text);
    };
    document.addEventListener("copy", onCopy);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- замены без HTTPS у браузеров нет
    document.execCommand("copy");
    document.removeEventListener("copy", onCopy);
    // Ответу команды не верим: WebKit говорит false, хотя скопировал. Без права на копию события copy нет
    if (!put.length) throw new Error("copy");
  }
}

/** Скопировать ключи; onCopied — до уведомления: увидели его — окно уже закрывается без вопроса. Сам ключ в уведомление не идёт: оно остаётся на экране после окна. */
export function useCopyKeys() {
  const t = useT();
  return async (text: string, n: number, onCopied: () => void): Promise<void> => {
    try {
      await copyText(text);
    } catch {
      toast(t("access.notCopied"));
      return;
    }
    flushSync(onCopied);
    toast(t("twoFactor.copied", { n }));
  };
}

/**
 * Ключи ещё нужны: закрывают вкладку — спросит браузер, уходят на другую страницу консоли — переход ждёт ответа.
 * Ответ — этот переход. inShell — окно живёт в оболочке, и переход его не закрывает.
 */
export function useKeepPage(needed: boolean, inShell = false): (() => void) | null {
  const held = useNav((s) => s.held);
  useEffect(() => {
    if (!needed || inShell) return;
    nav.setState({ guard: () => true });
    return () => {
      nav.setState({ guard: null, held: null });
    };
  }, [needed, inShell]);
  useEffect(() => {
    if (!needed) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("beforeunload", ask);
    };
  }, [needed]);
  return needed && !inShell ? held : null;
}
