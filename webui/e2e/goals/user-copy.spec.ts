import type { Page } from "@playwright/test";
import { expect, test } from "./goal.ts";

// Цель пользователя: «завести человека с теми же правами, что у коллеги» (встреча 2026-12-17). Путь — «Создать копию…»
// в списке пользователей. Итог на сервере: у копии те же роли и сроки ролей, те же группы и пределы сессий; копия —
// локальная, не из каталога.

interface User {
  id: string;
  login: string;
  roleIds: string[];
  roleUntil?: Record<string, string>;
  webSessions?: number;
  mobileSessions?: number;
  catalogId?: string | null;
  enabled?: boolean;
}
interface Group {
  id: string;
  name: string;
  memberIds: string[];
}

const main = (page: Page) => page.getByRole("main");
const wizard = (page: Page) => page.getByRole("dialog");

test("новый пользователь с правами коллеги", async ({ page, api, go }) => {
  await api.need("getAccess", "listAccessUsers", "listAccessGroups", "applyAccess");
  const users = () => api.all<User>("/access/users?limit=1000");
  const groups = () => api.all<Group>("/access/groups?limit=1000");
  const now = new Date().toISOString();
  // Коллега: локальный, включённый, с ролями без прошедших сроков (такие роли копия не берёт — это отдельный сценарий);
  // сначала тот, кто в группах: тогда проверка групп что-то значит
  const grouped = new Set((await groups()).flatMap((g) => g.memberIds));
  const source = (await users())
    .filter(
      (u) =>
        u.enabled !== false &&
        !u.catalogId &&
        u.roleIds.length > 0 &&
        Object.values(u.roleUntil ?? {}).every((until) => until > now),
    )
    .sort((a, b) => Number(grouped.has(b.id)) - Number(grouped.has(a.id)))[0];
  api.absent(!source, "нет локального пользователя с ролями");
  if (!source) return;
  // Логин несёт метку цели: уборка удаляет только эту копию
  const login = `goal${api.tag}`;
  await api.removeNew(
    "копия",
    users,
    (u) => u.id,
    (u) => u.login === login,
    async (fresh) => {
      const { version } = await api.get<{ version: string }>("/access");
      const gone = new Set(fresh.map((u) => u.id));
      // Удалённый пользователь не может остаться в группе: группы — без него, в той же правке
      const left = (await groups())
        .filter((g) => g.memberIds.some((id) => gone.has(id)))
        .map((g) => ({
          kind: "group",
          id: g.id,
          op: "set",
          value: { ...g, memberIds: g.memberIds.filter((id) => !gone.has(id)) },
        }));
      await api.send("POST", "/access/apply", {
        version,
        changes: [...left, ...fresh.map((u) => ({ kind: "user", id: u.id, op: "delete" }))],
        history: [],
        cellHistory: [],
      });
    },
  );

  await go();
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page
    .getByRole("tree", { name: "Права" })
    .getByRole("treeitem")
    .filter({ hasText: "Пользователи" })
    .first()
    .click();
  await main(page).getByPlaceholder("Поиск по логину").fill(source.login);
  const row = main(page)
    .getByRole("row")
    .filter({ has: page.getByRole("cell") })
    .filter({ hasText: source.login })
    .first();
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Создать копию…", exact: true }).click();
  await expect(wizard(page)).toContainText(`Копия пользователя ${source.login}`);
  await wizard(page).getByLabel("Логин").fill(login);
  const generate = wizard(page).getByRole("button", { name: "Сгенерировать" });
  if (await generate.count()) await generate.click();
  // Шаги мастера — как есть, без правок: копия берёт всё. Шагов немного: мастер, который не идёт дальше, — провал
  for (let step = 0; await wizard(page).getByRole("button", { name: "Далее" }).count(); step++) {
    expect(step, "мастер копии не уходит со шага").toBeLessThan(5);
    const text = await wizard(page).innerText();
    await wizard(page).getByRole("button", { name: "Далее" }).click();
    await expect.poll(() => wizard(page).innerText(), { message: "«Далее» сменило шаг мастера" }).not.toBe(text);
  }
  await wizard(page)
    .getByRole("button", { name: /^В черновик/ })
    .click();
  await page.getByRole("button", { name: "Применить…" }).click();
  await wizard(page).getByRole("button", { name: "Применить", exact: true }).click();
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);

  let copy: User | undefined;
  await expect
    .poll(async () => (copy = (await users()).find((u) => u.login === login))?.login, { message: "копия на сервере" })
    .toBe(login);
  if (!copy) return;
  expect([...copy.roleIds].sort(), "роли как у коллеги").toEqual([...source.roleIds].sort());
  expect(copy.roleUntil ?? {}, "сроки ролей как у коллеги").toEqual(source.roleUntil ?? {});
  expect({ web: copy.webSessions, mobile: copy.mobileSessions }, "пределы сессий").toEqual({
    web: source.webSessions,
    mobile: source.mobileSessions,
  });
  expect(copy.catalogId ?? null, "копия локальная").toBeNull();
  const all = await groups();
  const of = (id: string) =>
    all
      .filter((g) => g.memberIds.includes(id))
      .map((g) => g.name)
      .sort();
  expect(of(copy.id), "группы как у коллеги").toEqual(of(source.id));
});
