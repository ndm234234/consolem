import { useState } from "react";

/** Что уже отправлено: пока ответа нет, вторую такую же запись кнопка не начнёт. */
export function useBusy() {
  const [ids, setIds] = useState<readonly string[]>([]);
  return {
    busy: (id: string) => ids.includes(id),
    run: async <T>(id: string, work: () => Promise<T>): Promise<T> => {
      setIds((was) => [...was, id]);
      try {
        return await work();
      } finally {
        setIds((was) => was.filter((x) => x !== id));
      }
    },
  };
}
