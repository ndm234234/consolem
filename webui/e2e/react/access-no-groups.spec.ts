import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { clickApply, expect, test } from "../stand.ts";

// Система без групп пользователей и без сроков назначений, как NGP (контракт 0.77.0, запрос ngp 113040Z):
// нет операции listAccessGroups и возможности accessRoleUntil. Стенд тоже их не знает и отказывает 422.
test.use({ ui: "new" });

interface User {
  login: string;
  roleIds: string[];
  roleUntil: Record<string, string>;
}
const OPERATOR = "80000003-0000-4000-8000-000000000000";
const users = async (url: string) =>
  ((await (await fetch(`${url}/access/users?limit=1000`)).json()) as { items: User[] }).items;

/** Стенд — набор demo без групп и сроков; страница открыта заново. */
async function withoutGroups(page: Page, url: string) {
  const demo = JSON.parse(
    await readFile(path.resolve(import.meta.dirname, "../../../api/fixtures/demo.json"), "utf8"),
  ) as {
    reference: { capabilities: { operations: string[]; features: string[] } };
    access: { users: User[] };
  };
  const { operations, features } = demo.reference.capabilities;
  const fixturePatch = {
    reference: {
      capabilities: {
        operations: operations.filter((o) => o !== "listAccessGroups"),
        features: features.filter((f) => f !== "accessRoleUntil"),
      },
    },
    access: { groups: [], users: demo.access.users.map((u) => ({ ...u, roleUntil: {} })) },
  };
  const res = await fetch(`${url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture: "demo", fixturePatch, freezeClock: false }),
  });
  if (!res.ok) throw new Error(`Стенд не сбросился: ${res.status} ${await res.text()}`);
  await page.reload();
}

test("без групп и сроков: их нет на экране и в запросах, правка применяется", async ({ page, openApp, stand }) => {
  const asked: string[] = [];
  const sent: string[] = [];
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.endsWith("/access/groups")) asked.push(r.url());
    if (r.method() === "POST" && pathname.endsWith("/access/apply")) sent.push(r.postData() ?? "");
  });
  await openApp();
  await withoutGroups(page, stand.url);
  await page.getByRole("tab", { name: "Права", exact: true }).click();

  // Ни вкладки, ни ветки дерева, ни кнопки «Группа»
  await expect(page.locator("main").getByRole("tab", { name: "Пользователи" })).toBeVisible();
  await expect(page.locator("main").getByRole("tab", { name: "Группы пользователей" })).toHaveCount(0);
  await expect(page.getByRole("treeitem").filter({ hasText: "Группы пользователей" })).toHaveCount(0);
  await expect(page.getByRole("toolbar").getByRole("button", { name: "Группа", exact: true })).toHaveCount(0);

  // Список пользователей: ни отбора по группе, ни «В группу…», ни «Срок роли…»
  await page.getByRole("treeitem").filter({ hasText: "Пользователи" }).first().click();
  await expect(page.getByLabel("Группа", { exact: true })).toHaveCount(0);
  await page.getByPlaceholder("Поиск по логину").fill("guard3");
  await page.getByRole("checkbox", { name: /guard3$/ }).check();
  await expect(page.getByRole("button", { name: "Назначить роль…" })).toBeVisible();
  await page.getByRole("button", { name: "Ещё", exact: true }).click();
  const more = page.getByRole("menu");
  await expect(more.getByRole("menuitem", { name: "Сменить роль…" })).toBeVisible();
  await expect(more.getByRole("menuitem", { name: "В группу…" })).toHaveCount(0);
  await expect(more.getByRole("menuitem", { name: "Из группы…" })).toHaveCount(0);
  await expect(more.getByRole("menuitem", { name: "Срок роли…" })).toHaveCount(0);
  // И подзаголовка без пунктов нет
  await expect(more).not.toContainText("Группы");
  await page.keyboard.press("Escape");

  // Назначить роль выбранному: окно без срока
  await page.getByRole("button", { name: "Назначить роль…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /^Оператор/ }).check();
  await expect(dialog.getByLabel(/Роль действует до/)).toHaveCount(0);
  await dialog.getByRole("button", { name: /^В черновик/ }).click();

  // Карточка пользователя: ни групп, ни столбца срока
  await page.getByRole("button", { name: "guard3", exact: true }).click();
  await expect(page.getByRole("columnheader", { name: "Роль действует до" })).toHaveCount(0);
  await expect(page.getByLabel("Добавить в группу…")).toHaveCount(0);

  // Новый пользователь: шаг ролей без срока
  await page.getByRole("button", { name: "Пользователь", exact: true }).click();
  const wizard = page.getByRole("dialog");
  await wizard.getByLabel("Логин").fill("ngp.user");
  await wizard.getByRole("button", { name: "Сгенерировать" }).click();
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("checkbox", { name: /^Оператор/ }).check();
  await expect(wizard.getByLabel(/Роли действуют до/)).toHaveCount(0);
  await wizard.getByRole("button", { name: "Далее" }).click();
  await wizard.getByRole("button", { name: "В черновик" }).click();

  await page.getByRole("button", { name: "Применить…" }).click();
  await clickApply(page.getByRole("dialog").getByRole("button", { name: "Применить", exact: true }));
  await expect(page.getByRole("button", { name: "Применить…" })).toHaveCount(0);

  const now = await users(stand.url);
  expect(now.find((u) => u.login === "guard3")?.roleIds).toContain(OPERATOR);
  expect(now.find((u) => u.login === "ngp.user")?.roleIds).toEqual([OPERATOR]);
  expect(asked).toEqual([]);
  expect(sent).toHaveLength(1);
  const changes = (JSON.parse(sent[0] ?? "{}") as { changes: { kind: string; value?: { roleUntil?: object } }[] })
    .changes;
  expect(changes.filter((c) => c.kind === "group")).toEqual([]);
  expect(changes.filter((c) => Object.keys(c.value?.roleUntil ?? {}).length)).toEqual([]);
});

test("без групп: ключи — своей строкой дерева и открываются", async ({ page, openApp, stand }) => {
  await openApp();
  await withoutGroups(page, stand.url);
  await page.getByRole("tab", { name: "Права", exact: true }).click();
  await page.getByRole("treeitem", { name: /Ключи/ }).click();
  await expect(page.locator("main").getByRole("tab", { name: /Ключи/, selected: true })).toBeVisible();
});
