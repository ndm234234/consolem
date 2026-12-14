import { expect, test } from "../stand.ts";
import { main, target, withRules } from "./rules-stand.ts";

// Автоматизация: события поворотной камеры (ptz.*) в области считают только поворотные камеры (ae067ae8)
const DOMAIN = "10000001-0000-4000-8000-000000000000";

test("PTZ в области: подпись правила, «Состав», кнопка и окно выбора называют одно число — только поворотные камеры", async ({
  page,
  openApp,
  stand,
  ui,
}) => {
  await openApp();
  const alarm = { type: "unitAction", action: "alarm", target: { ...target([]), fromEvent: true }, params: {} };
  const inDomain = (event: string) => [
    { source: "unit", event, target: target([{ area: "domain", uid: DOMAIN }]), match: {} },
  ];
  await withRules(
    page,
    stand.url,
    [
      { name: "PTZ область", triggers: inDomain("ptz.moved"), steps: [alarm] },
      { name: "Движение в домене", triggers: inDomain("motion"), steps: [alarm] },
    ],
    "PTZ область",
  );
  const { items } = (await (await fetch(`${stand.url}/units?domainId=${DOMAIN}&kind=camera&limit=1000`)).json()) as {
    items: { properties: { ptz?: boolean } }[];
  };
  const ptz = items.filter((u) => u.properties.ptz === true).length;
  // Новая считает все поворотные камеры домена; старая — только те, что прочитало её дерево: в demo их две
  // (docs/react-plan.md, раздел 10). Пока камеры читаются, числа нет или оно меньше: ждём последнее
  const n = ui === "new" ? ptz : 2;
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(items.length);
  const head = main(page)
    .getByText(/^Если поворотная камера: пришла в пресет/)
    .first();
  await expect(head).toContainText(`«Домен 1» (${n})`);
  await expect(main(page).getByRole("button", { name: `Состав (${n})` })).toBeVisible();
  const pick = main(page).getByRole("button", { name: `любая камера домена «Домен 1» (${n})` });
  await pick.click();
  await expect(page.getByText(new RegExp(`1 домен — всего ${n} камер`))).toBeVisible();
  await page.getByRole("button", { name: "Отменить" }).last().click();

  await page.getByText("Движение в домене", { exact: true }).first().click();
  await expect(main(page).getByText(`любая камера домена «Домен 1» (${items.length})`).first()).toBeVisible();
});
