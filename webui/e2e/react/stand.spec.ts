import { once } from "node:events";
import net from "node:net";
import { clickApply, expect, startStand, test } from "../stand.ts";

// Сама обвязка (e2e/stand.ts): на неё опираются все сценарии
test.use({ ui: "new" });
const CAMERA = "30000121-0000-4000-8000-000000000000";

test("clickApply ждёт ответа на запись: сервер отвечает не сразу, прошлое «Применено» ещё на экране", async ({
  page,
  openApp,
  stand,
}) => {
  await openApp(`#node=${CAMERA}&tab=gen`);
  await page.route(/\/operations(\?|$)/, async (route) => {
    await new Promise((ok) => setTimeout(ok, 400));
    await route.continue();
  });
  const address = page.getByRole("region", { name: "Подключение" }).getByLabel("IP-адрес", { exact: true });
  for (const ip of ["192.168.2.98", "192.168.2.99"]) {
    await address.fill(ip);
    await page.getByRole("button", { name: "Показать план (1)" }).click();
    await clickApply(page.getByRole("dialog").getByRole("button", { name: "Применить (1)" }));
    const { properties } = (await (await fetch(`${stand.url}/units/${CAMERA}`)).json()) as {
      properties: Record<string, unknown>;
    };
    expect(properties["ip"]).toBe(ip);
    await expect(page.getByText(/^Применено: /).last()).toBeVisible();
  }
});

test("startStand: порт занят — ошибка, а не чужой сервер под видом стенда", async () => {
  const other = net.createServer().listen(0, "127.0.0.1");
  await once(other, "listening");
  const { port } = other.address() as net.AddressInfo;
  await expect(startStand([String(port)])).rejects.toThrow(`EADDRINUSE: address already in use 127.0.0.1:${port}`);
  other.close();
});
