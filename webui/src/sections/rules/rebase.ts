/** Значение текстом. Порядок полей объекта ничего не значит: поле сняли и поставили снова — это не правка. */
export const textOf = (v: unknown): string =>
  JSON.stringify(v, (_key, x: unknown) =>
    x !== null && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x,
  );
export const same = (a: unknown, b: unknown) => textOf(a) === textOf(b);

/** Своя правка поверх чужой: поля, которые человек изменил, — его, остальные — как теперь на сервере. */
export function rebase<T extends object>(before: T, mine: T, now: T): T {
  const was = new Map(Object.entries(before));
  const own = new Map(Object.entries(mine));
  const edited = (key: string) => !same(was.get(key), own.get(key));
  const merged = { ...now, ...Object.fromEntries([...own].filter(([key]) => edited(key))) };
  // Порядок полей — как в now: правку сравнивают строкой JSON
  return Object.fromEntries(Object.entries(merged).filter(([key]) => own.has(key) || !edited(key))) as T;
}
