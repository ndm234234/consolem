/* Черновик камеры и полные записи её детекторов: консоль дочитывает детекторы после того, как человек начал правку.
   Их поля не должны попасть в план и в операцию. До правки hwFresh не сдвигал вложенный снимок «до», и план
   показывал вид, чувствительность и зону детекторов как правки человека. Те же правила — у снимка камеры в
   черновике хранилища (cardDraft.cams).
   Запуск: python3 tools/check_ui.py tests/ui-chernovik-kamery-detektory.js */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  const CAM = "30000038-0000-4000-8000-000000000000";
  const rows = (await API.get("/units", { parentId: CAM, implements: "vms.detector/1", limit: LIM.pageMax })).items;
  // Детекторы в кэше — строками, без полных записей: так их оставляет дерево
  const toRows = () => rows.forEach((u) => {
    const n = find(u.uid).n;
    ["kind", "detectorKind", "sens", "sensitivity", "builtin", "template", "zone", "tpl"].forEach((k) => delete n[k]);
    n._row = true;
  });
  const labels = () => cardDiff().map((r) => r.label);

  pick(CAM);
  await until(() => cardBase?.id === CAM && !find(CAM).n._row && rows.every((u) => find(u.uid)));
  ok(rows.length > 1, "у камеры есть детекторы: " + rows.length);

  // ── Черновик камеры ──
  toRows();
  cardBaseSet({ id: CAM, snap: cardClone(find(CAM).n), folders: cardFolders(CAM) });
  setD(true);
  const n = find(CAM).n;
  n.preRecSec = (n.preRecSec || 0) + 1;
  const before = labels();
  await hwFullAll(rows.map((u) => u.uid));
  ok(rows.every((u) => !find(u.uid).n._row), "полные записи детекторов прочитаны");
  ok(JSON.stringify(labels()) === JSON.stringify(before), "план камеры не получил полей детекторов: " + labels().join(" | ").slice(0, 300));

  cardRestore();

  // ── Снимок камеры в черновике хранилища ──
  const st = (await API.get("/units", { implements: "vms.archive/1", limit: 1 })).items[0].uid;
  pick(st);
  await until(() => cardBase?.id === st);
  toRows();
  setD(true);
  cardDraft.cams = new Map([[CAM, cardClone(find(CAM).n)]]);
  const was = labels();
  await hwFullAll(rows.map((u) => u.uid));
  ok(JSON.stringify(labels()) === JSON.stringify(was), "план хранилища не получил полей детекторов камеры: " + labels().join(" | ").slice(0, 300));
  cardRestore();

  // ── Шаги операции, а не только подписи; отложенный черновик ──
  const api = () => JSON.stringify(cardApiItems(find(CAM).n, cardDiff()));
  const open = async (id) => { pick(id); await until(() => cardBase?.id === id && !find(id).n._row); };
  await open(CAM); toRows();
  cardBaseSet({ id: CAM, snap: cardClone(find(CAM).n), folders: cardFolders(CAM) });
  setD(true);
  find(CAM).n.name += " — правка";
  const steps = api(), kept = find(rows[0].uid).n;
  draftPark();
  await hwFullAll(rows.map((u) => u.uid));
  draftUnpark(CAM);
  ok(labels().length === 1 && api() === steps && steps.includes("правка"), "отложенный черновик: операция прежняя — " + api().slice(0, 300));

  // ── Правка вложенного детектора переживает чтение ──
  const was1 = kept.name;
  kept.name = was1 + " — моё";
  await hwFull(kept.id);
  ok(kept.name === was1 + " — моё" && labels().length === 2, "правка детектора осталась: " + labels().join(" | "));

  // ── Неисправность с сервера — не правка ──
  hwAddRow({ ...(await API.get("/units", { parentId: CAM, implements: "vms.detector/1", limit: 50 })).items[1], status: { link: "offline", fault: "conn" } });
  ok(labels().length === 2, "неисправность детектора не попала в план: " + labels().join(" | "));

  // ── Потоки камеры в снимке хранилища; «Сбросить» оставляет служебные поля ──
  cardRestore();
  await open(st); setD(true);
  const c = find(CAM).n, f0 = JSON.stringify(c._f);
  const thin = cardClone(c); thin._row = true; delete thin._f;
  cardDraft.cams = new Map([[CAM, thin]]);
  const list = cardClone({ v: c.streams }).v;
  list[0].fps = (list[0].fps || 0) + 1;
  hwSetStreams(CAM, list);
  ok(!labels().some((l) => /к\/с|оток/.test(l)), "потоки с сервера не попали в план хранилища: " + labels().join(" | ").slice(0, 200));
  await hwFull(CAM);
  cardRestore();
  ok(!c._row && !!f0 && JSON.stringify(c._f) === f0, "после «Сбросить» кодек и разрешение камеры на месте: " + JSON.stringify(c._f));

  // ── Поддетектор — форма по схеме: его свойства не попадают в план камеры ──
  const sub = (await API.get("/units", { implements: "vms.subdetector/1", limit: 1 })).items[0];
  const full = await API.get(`/units/${sub.uid}`), det = await API.get(`/units/${full.parentId}`), host = det.parentId;
  await open(host);
  if (!find(det.uid)) hwAddUnits([det]);
  if (!find(sub.uid)) hwAddUnits([full]);
  const sn = find(sub.uid).n; sn.props = {}; sn._row = true;
  cardBaseSet({ id: host, snap: cardClone(find(host).n), folders: cardFolders(host) });
  setD(true);
  unitFullApply(full);
  ok(Object.keys(sn.props).length > 0 && !labels().length, "поля поддетектора не попали в план камеры: " + labels().join(" | ").slice(0, 300));
  const key = Object.keys(sn.props)[0], mine = "моё";
  sn.props[key] = mine;
  unitFullApply(full);
  ok(sn.props[key] === mine && labels().length === 1, "правка поддетектора осталась: " + labels().join(" | ").slice(0, 300));
  cardRestore();

  // ── Детектор переехал к камере с черновиком: не «Добавить» ──
  const other = (await API.get("/units", { implements: "vms.detector/1", limit: 200 })).items.find((u) => u.parentId !== CAM && find(u.uid));
  await open(CAM); setD(true);
  const moved = await API.get(`/units/${other.uid}`);
  unitFullApply({ ...moved, parentId: CAM });
  ok(find(other.uid).p.id === CAM && !labels().length, "переехавший детектор не стал строкой «Добавить»: " + labels().join(" | "));
  cardRestore();
});
}
