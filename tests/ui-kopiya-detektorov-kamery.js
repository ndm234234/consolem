/* «Применить к другим…» камеры: новый детектор получает вид и настройки источника. До правки он создавался с видом
   «Другой» без настроек. Проверяет каждый вид аналитики набора, файл и процессор, которых нет на сервере получателя,
   детектор того же вида и имени у получателя и то, что план и отчёт называют пропущенное.
   Запуск: python3 tools/check_ui.py tests/ui-kopiya-detektorov-kamery.js */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  const WIN = "20000011-0000-4000-8000-000000000000";
  const SKIP = ["zone", "extraZones", "zoneTo", "objectSize", "plateWidth", "humanSize", "speedCalibArea", "scanWindow", "levelingRods", "objectCalibration", "peopleZone", "waterGauge"];
  const OWN = ["enabled", "trackedObjectsMax", "serverId", "stream"];
  const unit = (id) => API.get(`/units/${id}`);
  const detsOf = async (cam) => (await Promise.all((await API.get("/units", { parentId: cam, implements: "vms.detector/1", limit: LIM.pageMax })).items.map((u) => unit(u.uid))));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const create = async (items) => {
    const r = await API.post("/units", { idempotencyKey: opKey(), items });
    if (r.failed?.length) throw new Error("сервер не создал: " + JSON.stringify(r.failed));
    return r.done.map((x) => x.units[0].uid);
  };
  // Путь окна: отметить детекторы и камеры, показать план
  const plan = async (src, dets, cams) => {
    await until(() => !bq || bq.finished);
    openCopyDialog(src);
    dets.forEach((d) => cpToggleDet(d, true));
    cams.forEach((c) => cpPick(c, true));
    cpShowPlan();
    await until(() => !cp && document.querySelector("#bmodal.open .bk-table"));
    return document.querySelector("#bmodal .bk-table").innerText;
  };
  const apply = async () => {
    const was = bq;
    closeBulkModal(); bulkApply();
    await until(() => bq && bq !== was && bq.finished);
    return bq.steps.flatMap((s) => s.ops);
  };

  // ── Камера-источник со всеми видами аналитики набора ──
  const all = [];
  let cursor = null;
  do { const r = await API.get("/units", { implements: "vms.detector/1", cursor, limit: LIM.pageMax }); all.push(...r.items); cursor = r.nextCursor || null; } while (cursor);
  const byAk = new Map();
  all.filter((u) => u.properties.analyticsKind && !u.properties.builtin).forEach((u) => { if (!byAk.has(u.properties.analyticsKind)) byAk.set(u.properties.analyticsKind, u.uid); });
  ok(byAk.size >= 20, "видов аналитики в наборе: " + byAk.size);
  const cams = devicePool.filter((n) => n.type === "camera" && !hasNoSignal(srv(n.id)));
  await hwFullAll(cams.map((c) => c.id));
  for (const [ak, det] of byAk) {
    const src = find(det).p.id, u = await unit(det);
    const free = [];
    for (const c of cams) {
      if (free.length) break;
      if (c.id === src || nodeDomainId(find(c.id).n) !== nodeDomainId(find(src).n) || srv(c.id)?.id !== srv(src)?.id) continue;
      if (!(await detsOf(c.id)).some((x) => x.properties.analyticsKind === ak)) free.push(c.id);
    }
    if (!free.length) { ok(false, ak + ": нет камеры без такого детектора"); continue; }
    const before = new Set((await detsOf(free[0])).map((x) => x.uid));
    const text0 = await plan(src, [det], free);
    // Виды, которые не работают вместе на сервере: план называет причину и мешающий детектор, применять нечего
    if (document.querySelector("#bmodal .btn.pri").disabled) {
      ok(/мешает|предел/.test(text0), ak + ": план называет, почему сервер не примет детектор — " + text0.slice(-160));
      closeBulkModal(); bulkDraftSet({}); continue;
    }
    const ops = await apply(), made = (await detsOf(free[0])).filter((x) => !before.has(x.uid)), m = made[0];
    if (!m) { ok(false, ak + ": детектор не создан — " + ops.map((o) => o.msg).join("; ")); continue; }
    const said = ops.filter((o) => o.state === "skip").map((o) => o.msg).join("; ");
    const lost = Object.keys(u.properties).filter((k) => !SKIP.includes(k) && !OWN.includes(k) && u.properties[k] !== false && !eq(u.properties[k], m.properties[k]));
    ok(made.length === 1 && m.properties.analyticsKind === ak && m.properties.detectorKind === u.properties.detectorKind && lost.every((k) => said.includes(dacLabel(dacSchema(find(det).n)[k], k))),
      `${ak}: вид и настройки источника — ${made.length}, не перешли: ${lost.join(", ") || "нет"} ${said}`);
  }

  // ── Дым: настройки, файл нейросети и поток; один получатель на Linux, другой на Windows ──
  const FIRE = byAk.get("fireSmoke"), cam = find(FIRE).p.id, fu = await unit(FIRE);
  const file = ((await unitAction(srv(cam).id, "neural.listModels", {})).items || []).find((m) => m.path.endsWith("fire_smoke_v1.ann"))?.path;
  ok(!!file, "файл дыма и огня есть на сервере источника");
  const [smoke] = await create([{ kind: "det", parentId: cam, name: "Только дым", properties: { detectorKind: "other", analyticsKind: "fireSmoke", fireTarget: "smoke", confirmFrames: 9, ignoreMonochrome: true, neuralNet: { file } } }]);
  const tpl = (await unit(cam)).properties;
  const camOn = (serverId, name) => ({ kind: "camera", domainId: fu.domainId, name, properties: { vendor: tpl.vendor, model: tpl.model, ip: "10.99.0." + name.length, ...(serverId ? { serverId } : {}) } });
  const [lin, win] = [(await create([camOn(srv(cam).id, "Копия Linux")]))[0], (await create([camOn(WIN, "Копия на Windows")]))[0]];
  await hwEnsure([smoke, lin, win]); await hwFull(cam);
  await until(() => find(smoke) && find(lin) && find(win));
  const text = await plan(cam, [smoke], [lin, win]);
  ok(/дым/i.test(text) && !/Другой/.test(text), "план называет вид, а не «Другой»");
  ok(/Windows/.test(text), "план называет пропущенный файл с причиной: " + text.slice(-300));
  let ops = await apply();
  const onLin = (await detsOf(lin)).find((x) => textOf(x.name) === "Только дым")?.properties, onWin = (await detsOf(win)).find((x) => textOf(x.name) === "Только дым")?.properties;
  ok(onLin?.fireTarget === "smoke" && onLin.confirmFrames === 9 && onLin.ignoreMonochrome === true && onLin.neuralNet?.file === file, "Linux: все настройки — " + JSON.stringify(onLin));
  ok(onWin?.fireTarget === "smoke" && onWin.confirmFrames === 9 && !onWin.neuralNet?.file, "Windows: настройки без файла — " + JSON.stringify(onWin));
  ok(ops.filter((o) => o.state === "ok").length === 2 && ops.some((o) => o.state === "skip" && /Windows/.test(o.msg) && o.n.id === win), "отчёт: два создано, файл пропущен с причиной");

  // ── Такой детектор уже есть: не меняется и не повторяется, причина названа ──
  await hwFull(lin);
  const n0 = (await detsOf(lin)).length, again = await plan(cam, [smoke], [lin]);
  ok(/уже есть такой детектор/.test(again) && document.querySelector("#bmodal .btn.pri").disabled, "повтор: план называет причину, применять нечего");
  closeBulkModal(); bulkDraftSet({});
  ok((await detsOf(lin)).length === n0, "второго детектора нет");
  // Тот же вид, другое имя: появится ещё один, план об этом говорит
  const other = await plan(cam, [FIRE], [lin]);
  ok(/появится ещё один/.test(other) && /Только дым/.test(other), "тот же вид с другим именем назван в плане");
  closeBulkModal(); bulkDraftSet({});

  // ── Встроенный детектор: на ту же модель — с шаблоном, на другую — причина ──
  const bi = all.filter((u) => u.properties.builtin && u.properties.template && find(u.uid) && (find(u.uid).p.detectorOptions || []).some((o) => o.template === u.properties.template))[0];
  if (bi) {
    const bsrc = find(bi.uid).p, opt = bsrc.detectorOptions.find((o) => o.template === bi.properties.template);
    const to = cams.map((c) => find(c.id).n).find((c) => c.id !== bsrc.id && modelOf(c) === modelOf(bsrc) && !dcWhy(c, "t:" + opt.template, false));
    if (to) {
      const p0 = await plan(bsrc.id, [bi.uid], [to.id]);
      ops = await apply();
      const b = (await detsOf(to.id)).find((x) => x.properties.template === opt.template);
      ok(b?.properties.builtin === true && b.properties.detectorKind === bi.properties.detectorKind, "встроенный детектор создан с шаблоном камеры — " + (b ? "" : p0.slice(-200) + ops.map((o) => o.msg)));
    } else ok(true, "нет второй камеры этой модели без такого встроенного детектора");
  }

  // ── Вместе с настройками камеры и на камеру без сервера: детектор создаётся на сервере, а не только в отчёте ──
  const [mix] = await create([camOn(srv(cam).id, "Копия с записью")]);
  const [bare] = await create([camOn(undefined, "Камера без сервера!")]);
  await hwEnsure([mix, bare]); await until(() => find(mix) && find(bare));
  openCopyDialog(cam);
  ["rec", "enabled", "arch"].forEach((g) => cpToggleGroup(g, true));
  cpToggleDet(smoke, true); cpPick(mix, true); cpShowPlan(); cpShowPlan();
  await until(() => !cp && document.querySelector("#bmodal.open .bk-table"));
  ops = await apply();
  ok((await detsOf(mix)).filter((x) => x.properties.fireTarget === "smoke").length === 1, "вместе с записью и архивом: один детектор на сервере — " + ops.map((o) => o.label + " " + o.state + " " + o.msg).join("; "));
  const t2 = await plan(cam, [smoke], [bare]);
  ok(!/undefined|null|TypeError|Cannot/.test(t2), "камера без сервера: план без технической ошибки — " + t2.slice(-200));
  if (!document.querySelector("#bmodal .btn.pri").disabled) {
    ops = await apply();
    ok((await detsOf(bare)).some((x) => x.properties.fireTarget === "smoke") || ops.some((o) => o.msg), "камера без сервера: детектор создан или отказ назван");
  } else { closeBulkModal(); bulkDraftSet({}); }

  // ── Окно закрыли во время чтения: план не появляется ──
  openCopyDialog(cam); cpToggleDet(smoke, true); cpPick(win, true); cpShowPlan(); cpCancel();
  await new Promise((r) => setTimeout(r, 400));
  ok(!document.querySelector("#bmodal.open") && !bulkDraft.copyDets, "окно закрыто — плана нет");
});
}
