import { useQueryClient, type Query } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useEffectEvent, useId, useMemo, useRef, type ReactNode } from "react";
import { connection } from "../api/connection";
import { listUnits, putStreamWatch } from "../api/gen/contract";
import type { StreamMessage } from "../api/gen/contract.schemas";
import { openStream } from "../api/liveStream";
import { useSystem } from "../kinds/SystemProvider";
import { isNamed, namedOnScreen } from "./liveNames";
import { createLiveUpdates } from "./liveUpdates";

type Listener = (m: StreamMessage) => void;
/** Сколько ждём остальные имена экрана, мс */
const NAMES_PAUSE = 200;
interface LiveAccess {
  /** Что на экране, важное — первым */
  watch: (ids: string[]) => void;
  /** Что сверх того просит таблица или своя страница подсистемы; owner — кто просит */
  watchMore: (owner: string, ids: string[]) => void;
  /** Сообщения потока как есть */
  listen: (fn: Listener) => () => void;
}
const LiveContext = createContext<LiveAccess | null>(null);

/** Поток событий на всё время работы консоли. */
export function Live({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const { can, limits } = useSystem();
  const { idsMax, watchMax } = limits;
  const watches = can("putStreamWatch");
  // Список переживает переоткрытие потока
  const wanted = useRef({ screen: [] as string[], more: new Map<string, string[]>() });
  const send = useRef<() => void>(() => undefined);
  const listeners = useRef(new Set<Listener>());
  const access = useMemo<LiveAccess>(
    () => ({
      watch: (screen) => {
        wanted.current.screen = screen;
        send.current();
      },
      watchMore: (owner, ids) => {
        wanted.current.more.set(owner, ids);
        send.current();
      },
      listen: (fn) => {
        const all = listeners.current;
        all.add(fn);
        return () => void all.delete(fn);
      },
    }),
    [],
  );

  useEffect(() => {
    const readUnits = async (ids: string[]) => (await listUnits({ ids: ids.join(",") })).items;
    const updates = createLiveUpdates({ client, readUnits, idsMax });
    const stream = openStream({
      subscribe: connection().subscribe,
      putWatch: watches ? (clientId, ids) => putStreamWatch(clientId, { ids }) : null,
      watchMax,
      onMessage: (m) => {
        updates.push(m);
        for (const fn of listeners.current) fn(m);
      },
      onMissed: updates.reload,
    });
    send.current = () => {
      const { screen, more } = wanted.current;
      // Имена — последними: сверх предела остаются без событий они, а не строки
      stream.watch([...screen.slice(0, 1), ...[...more.values()].flat(), ...screen.slice(1), ...namedOnScreen(client)]);
    };
    send.current();
    // Имена приходят и уходят с экраном: список меняется следом, один раз на всю перерисовку
    let timer: ReturnType<typeof setTimeout> | undefined;
    const forget = client.getQueryCache().subscribe(({ query }) => {
      if (!isNamed(query as Query)) return;
      timer ??= setTimeout(() => {
        timer = undefined;
        send.current();
      }, NAMES_PAUSE);
    });
    return () => {
      forget();
      clearTimeout(timer);
      stream.close();
      updates.stop();
    };
  }, [client, idsMax, watchMax, watches]);

  return <LiveContext value={access}>{children}</LiveContext>;
}

export function useLive(): LiveAccess {
  const access = useContext(LiveContext);
  if (!access) throw new Error("useLive вне <Live>");
  return access;
}

/** Сообщения потока — экрану, которому мало обновлённого кэша. */
export function useStreamMessages(onMessage: Listener) {
  const { listen } = useLive();
  const latest = useEffectEvent(onMessage);
  useEffect(() => {
    return listen((m) => {
      latest(m);
    });
  }, [listen]);
}

/** Что на экране: события объектов сервер шлёт только по этому списку. Важное — первым. */
export function useWatch(ids: string[]) {
  const { watch } = useLive();
  useEffect(() => {
    watch(ids);
  }, [watch, ids]);
}
/** Строки таблицы: их событий дерево не просит. */
export function useWatchRows(ids: readonly string[]) {
  const { watchMore } = useLive();
  const owner = useId();
  const key = ids.join();
  useEffect(() => {
    watchMore(owner, key ? key.split(",") : []);
    return () => {
      watchMore(owner, []);
    };
  }, [watchMore, owner, key]);
}
