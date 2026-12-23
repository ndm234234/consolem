import { applyPlan, expect, test, type Api, type Unit } from "./goal.ts";

// Цель пользователя: «поставить серверу сертификат HTTPS, файлы которого уже лежат на нём». Путь — вкладка «Веб» сервера:
// «На сервере», пути к сертификату и ключу, план. Итог: у сервера именно этот сертификат, остальное прежнее.

interface Entry {
  name: string;
  path: string;
  type: string;
}
interface Certificate {
  subject: string;
  issuer: string;
  chain: string;
}
const act = async <T>(api: Api, uid: string, action: string, params: Record<string, unknown>) =>
  (await api.send<{ result: T }>("POST", `/units/${encodeURIComponent(uid)}/actions/${action}`, { params })).result;
const certificateOf = (u: Unit) =>
  (u.status as { observed?: { webCertificate?: Certificate | null } } | null | undefined)?.observed?.webCertificate ??
  null;

/** Файлы PEM на дисках сервера и в папках первого уровня. */
async function pemFiles(api: Api, uid: string) {
  const list = (path: string) =>
    act<{ items: Entry[] }>(api, uid, "files.list", { path }).then(
      ({ items }) => items,
      () => [],
    );
  const isFolder = (e: Entry) => e.type !== "file";
  const found: string[] = [];
  for (const root of (await list("")).filter(isFolder)) {
    const top = await list(root.path);
    const inner = await Promise.all(
      top
        .filter(isFolder)
        .slice(0, 30)
        .map((e) => list(e.path)),
    );
    for (const e of [...top, ...inner.flat()])
      if (e.type === "file" && /\.(pem|crt|cer|key)$/i.test(e.name)) found.push(e.path);
  }
  return [...new Set(found)].slice(0, 8);
}

/** Сервер на связи без сертификата и пара файлов на нём, которую он принимает. */
async function findPair(api: Api) {
  const servers = (await api.units("kind=server&limit=200")).filter(
    (u) => u.status?.link === "online" && certificateOf(u) === null && !u.denied?.length,
  );
  for (const server of servers.slice(0, 5)) {
    const files = await pemFiles(api, server.uid);
    for (const certificatePath of files)
      for (const privateKeyPath of files) {
        const info = await act<Certificate>(api, server.uid, "webcert.set", {
          certificatePath,
          privateKeyPath,
          check: true,
        }).catch(() => null);
        if (info) return { server, certificatePath, privateKeyPath, info };
      }
  }
  return null;
}

test("сертификат HTTPS из файлов на сервере", async ({ page, api, go }) => {
  await api.need("runUnitAction");
  const actions = (await api.kinds()).find((k) => k.kind === "server")?.actions ?? [];
  const has = (id: string, param?: string) =>
    actions.some((a) => a.id === id && (!param || a.params?.properties?.[param] !== undefined));
  api.absent(
    !has("webcert.set", "certificatePath") || !has("webcert.remove") || !has("files.list"),
    "сервер не берёт сертификат из файлов на своём диске",
  );
  const found = await findPair(api);
  api.absent(!found, "нет сервера без сертификата с годной парой файлов PEM");
  if (!found) return;
  const { server, certificatePath, privateKeyPath, info } = found;
  api.undo(`убрать сертификат «${server.name}»`, async () => {
    if (certificateOf(await api.unit(server.uid))) await act(api, server.uid, "webcert.remove", {});
  });

  await go(`#node=${server.uid}&tab=web`);
  const card = page.getByRole("region", { name: "Сертификат HTTPS" });
  await card.getByRole("radio", { name: "На сервере" }).check();
  const type = async (label: string, path: string) => {
    await card.getByLabel(label).fill(path);
    await card.getByLabel(label).press("Tab");
  };
  await type("Путь к сертификату", certificatePath);
  await type("Путь к ключу", privateKeyPath);
  // Сервер проверил пару до плана: что в ней, видно сразу
  await expect(card.getByText(info.subject, { exact: true })).toBeVisible();
  await expect(card.getByText("ключ подходит к сертификату", { exact: true })).toBeVisible();
  // Проверка ничего не сохранила
  expect(certificateOf(await api.unit(server.uid))).toBeNull();
  expect(await applyPlan(page)).toBe(true);

  const now = await api.unit(server.uid);
  const { subject, issuer, chain } = info;
  expect(certificateOf(now)).toMatchObject({ subject, issuer, chain, keyMatches: true });
  expect(now.properties["webServer"]).toEqual(server.properties["webServer"]);
  // И после перезагрузки карточка показывает сертификат сервера
  await go(`#node=${server.uid}&tab=web`);
  await expect(card.getByText(info.subject, { exact: true })).toBeVisible();
});
