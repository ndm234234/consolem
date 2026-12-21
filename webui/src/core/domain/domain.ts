import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { listUnits } from "../api/gen/contract";
import type { Unit } from "../api/gen/contract.schemas";
import { hasProfile } from "../kinds/system";
import { useSystem } from "../kinds/SystemProvider";
import { nav, useNav } from "../nav/nav";
import { keepPlaces } from "./places";

/** Домен, выбранный в рельсе: сужает все разделы. null — все домены. */
export const useDomainChoice = () => useNav((s) => s.domain);
/** Выбор домена — шаг истории: «Назад» возвращает прежний. */
export function chooseDomain(id: string | null) {
  nav.getState().chooseDomain(id);
}

/** Выбранный домен удалили — снова открыты все: иначе дерево пусто, а выбрать другой не из чего. */
export function useDomainGone() {
  const chosen = useDomainChoice();
  const { data, isFetching } = useDomains();
  const gone = chosen !== null && !isFetching && data?.every((d) => d.uid !== chosen);
  useEffect(() => {
    if (gone) nav.getState().forgetDomain(chosen);
  }, [gone, chosen]);
}

const picker = createStore<{ open: boolean }>(() => ({ open: false }));
/** Открыть или закрыть список доменов в рельсе: «Выбрать домен» на странице опций открывает его, как в старой. */
export function askDomain(open = true) {
  picker.setState({ open });
}
export const useDomainAsked = () => useStore(picker, (s) => s.open);

/** Домены системы: по имени, а после нового чтения — на прежних местах (places.ts). */
export function useDomains() {
  const { kinds } = useSystem();
  return useQuery({
    queryKey: ["units", "domains"],
    enabled: hasProfile(kinds, "core.domain/1"),
    queryFn: async ({ client, queryKey }) => {
      const answer = await listUnits({ implements: "core.domain/1" });
      return keepPlaces(client.getQueryData<Unit[]>(queryKey) ?? [], answer);
    },
  });
}
