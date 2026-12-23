import { expect } from "./stand.ts";

/** Правки другого администратора: мимо консоли, прямо на сервер. */
interface Stand {
  url: string;
}
export interface Unit {
  uid: string;
  name: string;
  version: string;
  domainId: string;
}

/** Объект создал кто-то другой */
export async function create(stand: Stand, item: object): Promise<Unit> {
  const res = await fetch(`${stand.url}/units`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ items: [item] }),
  });
  const { done } = (await res.clone().json()) as { done?: { units: Unit[] }[] };
  const unit = done?.[0]?.units[0];
  if (!unit) throw new Error(await res.text());
  return unit;
}
/** Объект удалил кто-то другой */
export async function remove(stand: Stand, uid: string) {
  const at = `${stand.url}/units/${uid}`;
  const { version } = (await (await fetch(at)).json()) as Unit;
  const res = await fetch(at, { method: "DELETE", headers: { "If-Match": `"${version}"` } });
  expect(res.ok, await res.text()).toBe(true);
}
/** Объект изменил кто-то другой */
export async function edit(stand: Stand, uid: string, body: object) {
  const at = `${stand.url}/units/${uid}`;
  const { version } = (await (await fetch(at)).json()) as Unit;
  const headers = { "Content-Type": "application/json", "If-Match": `"${version}"` };
  const res = await fetch(at, { method: "PATCH", headers, body: JSON.stringify(body) });
  expect(res.ok, await res.text()).toBe(true);
}
