/* Поля видов аналитики вне мастера (прототип 158, ревью): «Применить к другим» с файлами СИЗ и полями чужого вида,
   план окна без скрытых зависимых полей, пустой вариант списка с подписью, рамка ошибки у номеров классов.
   На странице без этих функций проверять нечего. Запуск: python3 tools/check_ui.py --page <прототип> tests/ui-detektor-vidy.js */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  let has = false;
  try { has = typeof dkWants === "function" && typeof dacCopyPlan === "function"; } catch (e) { has = false; }
  if (!has) { ok(true, "на этой странице нет полей видов аналитики: проверять нечего"); return; }
  const PPE = "30000044-0086-4000-8000-000000000001", AUDIO = "30000041-0087-4000-8000-000000000001";
  const WIN = "20000011-0000-4000-8000-000000000000", HELMET = "helmet_v1.ann";
  const unit = (id) => API.get(`/units/${id}`);
  const patch = async (id, properties) => API.patch(`/units/${id}`, { properties }, (await unit(id)).version);
  const make = async (from, properties) => {
    const u = await unit(from), p = { ...u.properties, ...properties };
    const r = await API.post("/units", { idempotencyKey: opKey(), items: [{ kind: "det", parentId: u.parentId, name: "Проверка видов", properties: p }] });
    if (!r.done?.[0]) throw new Error("сервер не создал детектор: " + JSON.stringify(r.failed));
    const uid = r.done[0].units[0].uid; await hwEnsure([uid]);
    return uid;
  };
  // План «Применить к другим» одному получателю, группы — отмеченные заранее
  const plan = async (src, dst) => {
    await until(() => !bq || bq.finished);
    await hwFull(src); await hwFull(dst);
    detCopyOpen(src);
    await until(() => dac && !dac.busy && dac.load !== "load");
    dacPick(dst, true); dacPlan();
    await until(() => dac && dac.plan);
    const p = dac.plan; dacCancel();
    return { t: p.targets[0], err: p.skipped };
  };

  // ── Файлы СИЗ: сервер Windows их не принимает — получатель пропущен с причиной ──
  const models = (await unitAction((await unit(PPE)).properties.serverId || detServerId(find(PPE).p, find(PPE).n), "neural.listModels", {})).items || [];
  const file = models.find((m) => m.path.endsWith(HELMET))?.path;
  ok(!!file, "на сервере детектора есть файл каски");
  await patch(PPE, { ppeNets: { segmentation: null, classification: [{ file }] } });
  const win = await make(PPE, { serverId: WIN, ppeNets: undefined });
  const lin = await make(PPE, { ppeNets: undefined });
  await until(() => find(win) && find(lin));
  let r = await plan(PPE, win);
  ok(r.t && !("ppeNets" in r.t.patch) && r.t.skip.some((x) => /Windows/.test(x)), "файлы СИЗ на сервер Windows: пропуск с причиной — " + JSON.stringify(r.t?.skip || r.err));
  r = await plan(PPE, lin);
  ok(r.t && r.t.patch.ppeNets?.classification?.[0]?.file === file && !r.t.skip.length, "файлы СИЗ на сервер Linux: копируются — " + JSON.stringify([r.t?.patch, r.t?.skip]));
  await patch(PPE, { ppeNets: { classification: [{ file: file.replace(HELMET, "net-takogo.ann") }] } }).catch(() => null);
  r = await plan(PPE, lin);
  ok(r.t && !("ppeNets" in r.t.patch) && r.t.skip.length === 1, "файла СИЗ нет на сервере получателя: пропуск с причиной — " + JSON.stringify(r.t?.skip));

  // ── Поле прежнего вида: сервер хранит его, «Применить к другим» не отправляет ──
  const was = await make("30000038-0085-4000-8000-000000000001", { fireTarget: "fire" });
  await patch(was, { analyticsKind: "audio", noiseShare: 7 });
  await until(() => find(was));
  ok((await unit(was)).properties.fireTarget === "fire", "сервер хранит поле прежнего вида");
  r = await plan(was, AUDIO);
  ok(r.t && r.t.patch.noiseShare === 7 && !("fireTarget" in r.t.patch), "копия: поле своего вида есть, поля прежнего вида нет — " + JSON.stringify(r.t?.patch || r.err));

  // ── «Что закрывать маской» — только у маскирования и только в своей группе ──
  const keys = (n) => dacGroupsFor(n).map((g) => g[0]);
  ok(!keys(find(PPE).n).includes("mask") && DAC_GROUPS.filter((g) => g[2].includes("maskParts")).length === 1, "группа «Что закрывать маской» — не у СИЗ, поле в одной группе");

  // ── Окно: скрытое зависимое поле в план и запрос не идёт ──
  await hwFull(AUDIO);
  const a = find(AUDIO).n;
  dfxPut(AUDIO, "noiseShare", 9);
  ok(dfxPatch(a).noiseShare === 9, "доля шума изменена — в запросе");
  dfxPut(AUDIO, "soundEvent", "lost");
  const rows = []; dfxDiffRows(a, (k, l) => rows.push(l));
  ok(!("noiseShare" in dfxPatch(a)) && dfxPatch(a).soundEvent === "lost" && rows.length === 1, "«Звук пропал»: доли шума нет ни в запросе, ни в плане — " + JSON.stringify(rows));
  dfxPut(AUDIO, "soundEvent", undefined); dfxPut(AUDIO, "noiseShare", undefined);

  // ── Дым и огонь: «Искать мелкие объекты по частям кадра» вместо «Сканирующего окна» ──
  const FIRE = "30000038-0085-4000-8000-000000000001";
  await hwFull(FIRE);
  ok(dfxProp(find(FIRE).n, "scanMode") && !dfxProp(find(FIRE).n, "scanWindow"), "у дыма и огня есть поиск по частям кадра и нет «Сканирующего окна»");

  // ── Уход из числового поля не перерисовывает окно: щелчок, которым из него ушли, не теряется ──
  pick(FIRE, { force: true });
  const q = (s) => document.querySelector("#main " + s);
  await until(() => q("[data-dfx=confirmFrames] input") && q("[data-dfx=ignoreMonochrome] .sw"));
  const num = q("[data-dfx=confirmFrames] input"), sw = q("[data-dfx=ignoreMonochrome] .sw");
  num.value = "9"; num.dispatchEvent(new Event("input", { bubbles: true }));
  num.dispatchEvent(new Event("change", { bubbles: true }));
  ok(sw.isConnected && dfxPatch(find(FIRE).n).confirmFrames === 9, "после числа переключатель на месте, число в черновике");
  dfxPut(FIRE, "confirmFrames", undefined);

  // ── Список с подписью пустого варианта: к нему можно вернуться ──
  const sp = { type: "string", enum: ["lost", "signal"] };
  const box = document.createElement("div");
  box.innerHTML = sfFieldHtml("dcf", "x", "soundEvent", sp, "signal", { emptyLabel: "Все события звука" });
  const sel = box.querySelector("select");
  ok(sel.options[0].value === "" && sel.value === "signal", "выбрано событие — «Все события звука» остаётся в списке");
  sel.value = "";
  ok(sfParse(sp, sel) === undefined, "пустой вариант убирает значение, а не пишет пустую строку");
});
}
