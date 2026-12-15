/* Поля детектора, сброс к умолчаниям и перенос настроек (прототип 157, пробелы C18, CX2, F205, F386, F144, C22, C15, C16
   против Axxon One): страны и живость лица, нейросеть и нейрофильтр с файлами и процессором с сервера, сканирующее окно,
   режим мета-детектора, вкладка «Автоматизация» только у детектора с событиями, «Лента сработок» из журнала сервера,
   «Сбросить к умолчаниям…» и «Применить к другим…» из меню «Ещё». Все действия — щелчками по элементам страницы и
   событием change у полей; значения проверяются на сервере (GET /units/{uid}). Служебные операции стенда
   (POST /test/events) у встроенного сервера страницы выключены: сценарий подставляет клиенту свой стенд с testSupport,
   как tests/ui-server-v-domen.js. Страница работает со стендом по сети (check_webui.py, check_stand.py) — служебные операции
   есть у него самого, подмены нет. На странице без этих функций проверять нечего.
   Запуск: python3 tools/check_ui.py --page index_157_okno-detektora-polya.html tests/ui-detektor-polya.js */
with (appScope) {
UiCheck(async ({ ok, until, sleep }) => {
  let has = false;
  try { has = typeof detResetOpen === "function"; } catch (e) { has = false; }
  if (!has) { ok(true, "функций ещё нет: на этой странице нет сброса и переноса настроек детектора, проверять нечего"); return; }

  const NEURAL = "30000027-0002-4000-8000-000000000000", TRK = "30000027-0001-4000-8000-000000000000";
  const CAM_SB = "30000155-0000-4000-8000-000000000000", CAM_UP = "30000157-0000-4000-8000-000000000000", CAM_HG = "30000180-0000-4000-8000-000000000000";
  const MODELS = "/opt/AxxonSoft/AxxonOne/Models/";
  const main = () => document.getElementById("main");
  const vis = (e) => !!e && e.offsetParent !== null;
  const btnIn = (root, t) => [...(root || document).querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t) && vis(b));
  const modal = () => document.querySelector("#bmodal.open");
  const unit = async (uid) => API.get(`/units/${uid}`);
  const props = async (uid) => (await unit(uid)).properties;
  const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v;
  const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  let keyN = 0;
  const key = () => `${opKey()}-${++keyN}`;
  const untilA = async (fn, ms = 8000) => { for (let i = 0; i < ms / 50; i++) { try { if (await fn()) return true; } catch (e) {} await sleep(50); } return false; };
  const detOf = async (kind, extra) => (await API.get("/units", { implements: "vms.detector/1", limit: 500 })).items.filter((u) => u.properties.analyticsKind === kind && (!extra || extra(u)));
  // Операция сервера как у окна: одна запись, JSON Merge Patch
  const patch = async (uid, p) => { const u = await unit(uid); return API.post("/operations", { idempotencyKey: key(), items: [{ uid, patch: { properties: p } }], expectedVersions: { [uid]: u.version } }); };
  const make = async (cam, name, p) => {
    const r = await API.post("/units", { idempotencyKey: key(), items: [{ kind: "det", parentId: cam, name, properties: { builtin: false, detectorKind: "other", analyticsKind: "neural", sensitivity: 50, enabled: true, ...p } }] });
    if (!r.done?.[0]) throw new Error("сервер не создал детектор «" + name + "»: " + JSON.stringify(r.failed).slice(0, 300));
    return r.done[0].units[0].uid;
  };
  const open = async (uid) => {
    goApp("hw"); await hwEnsure([uid]); pick(uid);
    ok(await until(() => main().querySelector(`[data-dw="${uid}"]`)), `окно детектора ${uid.slice(0, 13)} открыто`);
    // Поддетекторы есть не у всех: без них окно ничего не дочитывает, и dwLoaded не наступит
    await until(() => !dwHasSubs(find(uid).n) || (!dwBusy.has(uid) && dwLoaded.has(uid)));
    await sleep(150);
  };
  // Меню «Ещё» и его пункт — настоящими щелчками
  const menuItem = (t) => [...document.querySelectorAll('button[role="menuitem"]')].find((b) => b.textContent.trim().startsWith(t));
  const viaMenu = async (t) => {
    const more = btnIn(main(), "Ещё");
    ok(!!more, `кнопка «Ещё» есть (пункт «${t}»)`);
    more?.click();
    ok(await until(() => menuItem(t)), `в меню «Ещё» есть пункт «${t}»`);
    const it = menuItem(t); ok(!!it && !it.disabled, `пункт «${t}» доступен${it?.disabled ? ": " + (it.dataset.tip || it.title || "") : ""}`);
    it?.click();
    ok(await until(() => modal()), `пункт «${t}»: окно открылось`);
  };
  const text = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();
  const closeModal = () => { const b = btnIn(modal(), "Отменить") || btnIn(modal(), "Назад"); b?.click(); };
  const planRows = () => [...(modal()?.querySelectorAll(".bk-table tbody tr") || [])].map((r) => text(r));
  // Выполнить окно «План» кнопкой с заданным началом текста; ждать конца операции
  const goPlan = async (label) => {
    const was = bq;
    const b = btnIn(modal(), label); ok(!!b && !b.disabled, `кнопка «${label}» доступна`);
    b?.click();
    ok(await until(() => bq && bq !== was && bq.finished, 30000), "операция закончилась");
    await sleep(200);
  };
  // «Отменить» в уведомлении об операции и ожидание, пока сервер вернёт прежнее
  const undo = async (check, what) => {
    const u = await until(() => document.querySelector("#ttu-undo .ttu-act"));
    ok(u, `${what}: в уведомлении есть «Отменить»`);
    document.querySelector("#ttu-undo .ttu-act")?.click();
    ok(await untilA(check, 12000), `${what}: «Отменить» вернул прежние значения на сервере`);
    // Отмена дошла до конца: очередь пуста (bq — null)
    ok(await until(() => !bq), `${what}: после «Отменить» очередь пуста`);
    await sleep(200);
  };
  // Правка в окне детектора: «Показать план (N)» в подвале карточки → «Применить» в окне плана
  const applyWin = async (uid) => {
    const was = bq;
    const foot = btnIn(document.getElementById("cardFoot"), "Показать план");
    ok(!!foot, "после правки в подвале карточки есть «Показать план»");
    foot?.click();
    ok(await until(() => modal()?.querySelector(".bk-table")), "план открылся");
    const rows = planRows();
    modal()?.querySelector(".btn.pri")?.click();
    ok(await until(() => bq && bq !== was && bq.finished, 30000), "операция закончилась");
    await sleep(250);
    return rows;
  };
  const setSel = (el, v) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
  const secOf = (k) => main().querySelector(`[data-dfx-sec="${k}"]`);
  const section = async (name, fn) => { try { await fn(); } catch (e) { ok(false, `${name}: исключение ${e.message || JSON.stringify(e)} ${(e.stack || "").split("\n")[1]}`); } };

  // Служебные операции стенда нужны для C22: встроенный сервер страницы их не имеет, клиент временно говорит со вторым
  // сервером того же набора; события его потока идут в страницу (как в tests/ui-server-v-domen.js). У стенда по сети
  // они есть (пустое событие он отклоняет сам, а не словами TEST_SUPPORT_OFF) — сценарий идёт против него
  const onStand = (await API.raw("POST", "/test/events", {})).body?.code !== "TEST_SUPPORT_OFF";
  const stand = onStand ? null : ConsolemApi.create({ server: ConsolemServer.create({ fixture: window.CONSOLEM_FIXTURE, fixtures: window.CONSOLEM_FIXTURES, openapi: window.CONSOLEM_OPENAPI, testSupport: true }) });
  const apiKeys = ["raw", "get", "post", "put", "patch", "del", "subscribe"], apiOrig = {};
  if (stand) {
    apiKeys.forEach((k) => { apiOrig[k] = API[k]; API[k] = stand[k]; });
    stand.subscribe((m) => apiOnEvent(m), apiReload);
  }
  goApp("hw");
  await hwEnsure([NEURAL, TRK]);

  // ── C15: сброс к умолчаниям ──
  const mkResetCandidates = async () => {
    const a = await make(CAM_SB, "Сброс: цех", { classes: ["person", "car"], sensitivity: 70 });
    const b = await make(CAM_HG, "Сброс: ангар", { classes: ["person", "bike"], showTracks: false });
    return [a, b];
  };
  let R = [];
  await section("C15", async () => {
    // Зона — мышью: ручку первой точки области тянем по кадру, потом «Показать план» → «Применить»
    await open(NEURAL);
    const stage = () => main().querySelector(".dw-stage");
    const at = (fx, fy) => { const r = stage().getBoundingClientRect(); return { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: r.x + r.width * fx, clientY: r.y + r.height * fy }; };
    const zone0 = (await props(NEURAL)).zone, p0 = zone0.points[0];
    const handle = stage().querySelector('[data-h="area:z0:0"]');
    ok(!!handle, "на кадре есть ручка первой точки зоны");
    handle?.dispatchEvent(new MouseEvent("mousedown", at(p0[0], p0[1])));
    window.dispatchEvent(new MouseEvent("mousemove", at(0.1, 0.3)));
    window.dispatchEvent(new MouseEvent("mousemove", at(0.2, 0.2)));
    window.dispatchEvent(new MouseEvent("mouseup", at(0.2, 0.2)));
    await sleep(150);
    const zrows = await applyWin(NEURAL);
    ok(zrows.some((r) => /Зон|Област/.test(r)), "строка плана про зону: " + zrows.join(" / "));
    const zone1 = (await props(NEURAL)).zone;
    ok(Math.abs(zone1.points[0][0] - 0.2) < 0.03 && Math.abs(zone1.points[0][1] - 0.2) < 0.03, "зона на сервере повторяет движение мыши: " + JSON.stringify(zone1.points[0]));
    // Сброс только зоны и размеров возвращает область «вся картинка»
    await viaMenu("Сбросить к умолчаниям");
    ok(await until(() => modal().querySelector(".bk-table") && !btnIn(modal(), "Всё")?.disabled), "окно прочитало умолчания");
    btnIn(modal(), "Только зоны и размеры на кадре").click();
    ok(await until(() => btnIn(modal(), "Только зоны и размеры на кадре")?.classList.contains("on") && !/Загрузка/.test(text(modal())) && modal().querySelector(".bk-table")), "режим «Только зоны и размеры на кадре»: таблица прочитана");
    const vrows = [...modal().querySelectorAll(".bk-table tbody tr")].map((r) => text(r));
    ok(vrows.length > 0 && vrows.every((r) => /Зон|Област|Размер/.test(r)), "в таблице только зоны и размеры: " + vrows.join(" / "));
    btnIn(modal(), "Показать план").click();
    ok(await until(() => btnIn(modal(), "Сбросить (")), "план зоны открылся");
    await goPlan("Сбросить (");
    const zone2 = (await props(NEURAL)).zone;
    ok(!zone2 || zone2.points?.length !== 4 || !same(zone2, zone1), "зона на сервере сброшена: " + JSON.stringify(zone2));
    await undo(async () => same((await props(NEURAL)).zone, zone1), "сброс зоны");
    // Прежнюю зону вернёт «Отменить»; дальше сценарий возвращает исходную зону сам
    await patch(NEURAL, { zone: zone0 });
    await sleep(300);
    const was = await props(NEURAL);
    await open(NEURAL);
    await viaMenu("Сбросить к умолчаниям");
    ok(/Сбросить к умолчаниям/.test(text(modal().querySelector(".bm-h, h3, header") || modal())), "окно называется «Сбросить к умолчаниям»");
    ok(await until(() => modal().querySelector(".bk-table")), "в окне — таблица «Параметр — Сейчас — Станет»");
    const modes = [...modal().querySelectorAll(".dac-mode button")].map((b) => b.textContent.trim());
    ok(modes.join("|") === "Всё|Только зоны и размеры на кадре|Только остальные настройки", "три режима сброса: " + modes.join("|"));
    ok(await until(() => !btnIn(modal(), "Всё")?.disabled), "кнопки режимов доступны после чтения");
    btnIn(modal(), "Только остальные настройки").click();
    ok(await until(() => btnIn(modal(), "Только остальные настройки")?.classList.contains("on") && !/Загрузка/.test(text(modal())) && modal().querySelector(".bk-table")), "режим «Только остальные настройки» выбран, таблица прочитана");
    const rows = [...modal().querySelectorAll(".bk-table tbody tr")].map((r) => text(r));
    ok(rows.length > 0 && !rows.some((r) => /Зона|Область/.test(r)), "режим «остальные»: зоны в таблице нет: " + rows.join(" / "));
    btnIn(modal(), "Показать план").click();
    ok(await until(() => btnIn(modal(), "Сбросить (")), "открылся план со «Сбросить (N)»");
    const plan = planRows();
    ok(plan.length === rows.length, `в плане столько же строк, сколько в таблице (${plan.length})`);
    await goPlan("Сбросить (");
    const now = await props(NEURAL);
    ok(same(now.zone, was.zone), "зона на сервере не тронута");
    ok(now.classes === undefined || same(now.classes, ["person", "car", "bike"]) || now.classes === null, "список классов вернулся к умолчанию: " + JSON.stringify(now.classes));
    ok(now.showTracks !== was.showTracks || now.showTrackLifespan !== was.showTrackLifespan || now.similarSearch !== was.similarSearch || now.classes !== was.classes, "хотя бы одно значение изменилось");
    await undo(async () => same(await props(NEURAL), was), "сброс");
    ok(same(await props(NEURAL), was), "после «Отменить» объект как был");

    // Режим «Всё» и «такие же детекторы» с двумя получателями на других серверах
    R = await mkResetCandidates();
    const before = await Promise.all([NEURAL, ...R].map(props));
    await open(NEURAL);
    await viaMenu("Сбросить к умолчаниям");
    ok(await until(() => modal().querySelector(".bk-table")), "режим «Всё»: таблица есть");
    ok(!modal().querySelector(".dac-q"), "пока переключатель выключен, получателей в окне нет");
    const sw = modal().querySelector(".dac-also-sw .sw");
    ok(!!sw && sw.getAttribute("aria-checked") === "false", "переключатель «Сбросить и такие же детекторы» выключен");
    ok(sw?.parentElement.nextElementSibling?.classList.contains("dw-help") || !!sw?.closest(".dac-also-sw")?.querySelector(":scope > .dw-help"), "подсказка к переключателю — ниже, отдельной строкой");
    sw.click();
    ok(await until(() => modal().querySelectorAll(".cp-pick").length === 2), "после включения — два детектора того же вида: " + modal().querySelectorAll(".cp-pick").length);
    ok(R.every((id) => [...modal().querySelectorAll(".cp-pick .cp-name")].some((n) => /Сброс:/.test(n.textContent))), "оба получателя в списке");
    modal().querySelector(".cp-all input").click();
    ok(await until(() => /Выбрано: 2/.test(text(modal().querySelector(".dac-cnt")))), "счётчик «Выбрано: 2»");
    btnIn(modal(), "Показать план").click();
    ok(await until(() => btnIn(modal(), "Сбросить (")), "план открылся");
    ok(modal().querySelectorAll(".dac-h").length === 3, "в плане три детектора: источник и два получателя");
    await goPlan("Сбросить (");
    const after = await Promise.all([NEURAL, ...R].map(props));
    ok(after.slice(1).every((p) => p.classes === undefined || p.classes === null || same(p.classes, ["person"]) === false), "у получателей классы сброшены: " + JSON.stringify(after.slice(1).map((p) => p.classes)));
    ok(after.every((p, i) => p.sensitivity === before[i].sensitivity), "чувствительность у всех трёх прежняя: " + after.map((p) => p.sensitivity).join(", "));
    await undo(async () => (await Promise.all([NEURAL, ...R].map(props))).every((p, i) => same(p, before[i])), "сброс с такими же");
  });

  // ── C16: применить к другим ──
  let C = [];
  await section("C16", async () => {
    await patch(NEURAL, { neuralNet: { file: MODELS + "person_v3.ann", processor: "gpu" }, decoder: "gpu", sensitivity: 33, alarmKinds: ["motion"] });
    await until(() => true); await sleep(300);
    const src = await props(NEURAL);
    ok(src.neuralNet?.file === MODELS + "person_v3.ann" && src.decoder === "gpu", "источник: нейросеть person_v3.ann на GPU и декодер GPU");
    const sb = R[0], hg = R[1];
    await open(NEURAL);
    await viaMenu("Применить к другим");
    ok(await until(() => modal().querySelectorAll(".cp-pick").length >= 2), "список получателей прочитан с сервера");
    ok(modal().querySelectorAll(".cp-pick").length === 2, "получателей два: " + modal().querySelectorAll(".cp-pick").length);
    ok(!!modal().querySelector(".bk-scope"), "есть блок уточнений получателей (серверы, модели камер)");
    // Группы: у нейротрекера есть «Нейросеть и процессор», у движения её нет
    const groups = [...modal().querySelectorAll(".cp-group")].map((g) => text(g));
    ok(groups.includes("Нейросеть и процессор") && groups.includes("Условия и пороги"), "группы нейротрекера: " + groups.join(" | "));
    ok(/Встроенные детекторы камеры настраивает сама камера, их в списке нет\./.test(text(modal().querySelector(".cp-src"))) && /поддетекторы/.test(text(modal().querySelector(".cp-src"))), "подпись источника: почему нет встроенных детекторов и что не копируется: " + text(modal().querySelector(".cp-src")));
    // Новый детектор, созданный после первого открытия окна, при следующем открытии есть в списке
    closeModal();
    ok(await until(() => !modal()), "окно закрыто");
    const third = await make(CAM_UP, "Перенос: упаковка", { classes: ["person"] });
    C = [third];
    await open(NEURAL);
    await viaMenu("Применить к другим");
    ok(await until(() => modal().querySelectorAll(".cp-pick").length === 3), "после создания нового детектора окно показывает 3 получателя: " + modal().querySelectorAll(".cp-pick").length);
    ok([...modal().querySelectorAll(".cp-pick .cp-name")].some((n) => /Перенос: упаковка/.test(n.textContent)), "новый детектор «Перенос: упаковка» — в списке");
    // Фильтр по серверу
    const facets = [...modal().querySelectorAll(".bk-scope button")].map((b) => text(b));
    ok(facets.some((t) => /Цех/.test(t)) && facets.some((t) => /Ангар/.test(t)), "в уточнениях есть серверы «Цех» и «Ангар»: " + facets.join(" | "));
    [...modal().querySelectorAll(".bk-scope button")].find((b) => /Цех/.test(b.textContent))?.click();
    ok(await until(() => modal().querySelectorAll(".cp-pick").length === 2), "фильтр по серверу «Цех»: два детектора: " + modal().querySelectorAll(".cp-pick").length);
    ok([...modal().querySelectorAll(".cp-pick .cp-meta")].every((n) => /Цех/.test(n.textContent)), "в списке только детекторы сервера «Цех»");
    [...modal().querySelectorAll(".bk-scope button")].find((b) => /^все/.test(b.textContent.trim()))?.click();
    ok(await until(() => modal().querySelectorAll(".cp-pick").length === 3), "фильтр снят: три детектора");
    // Поиск не теряет выбранное; Shift выбирает ряд
    const rowsEl = () => [...modal().querySelectorAll(".cp-pick")];
    const names = () => rowsEl().map((r) => text(r.querySelector(".cp-name")));
    const first = rowsEl()[0];
    first.querySelector("input").click();
    ok(await until(() => /Выбрано: 1/.test(text(modal().querySelector(".dac-cnt")))), "один отмечен: «Выбрано: 1»");
    const search = (v) => { const q = modal().querySelector(".dac-q input"); q.value = v; q.dispatchEvent(new Event("input", { bubbles: true })); };
    search("Ангар");
    ok(await until(() => rowsEl().length === 1), "поиск «Ангар» оставил одну строку");
    ok(/Выбрано: 1/.test(text(modal().querySelector(".dac-cnt"))), "во время поиска выбранный вне поиска не потерян");
    search("");
    ok(await until(() => rowsEl().length === 3 && /Выбрано: 1/.test(text(modal().querySelector(".dac-cnt")))), "поиск очищен: три строки, «Выбрано: 1»");
    const rows3 = rowsEl(), last = rows3[2];
    last.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, shiftKey: true, button: 0 }));
    last.querySelector("input").click();
    ok(await until(() => /Выбрано: 3/.test(text(modal().querySelector(".dac-cnt")))), "Shift + щелчок по последнему отмечает ряд: «Выбрано: 3»");
    // Группа «Нейросеть и процессор» отмечена; план
    const grp = [...modal().querySelectorAll(".cp-group")].find((g) => /Нейросеть и процессор/.test(g.textContent));
    ok(grp?.querySelector("input")?.checked, "группа «Нейросеть и процессор» отмечена");
    // Оставить получателей «Цех» и «Ангар» из первых двух
    const hgRow = rowsEl().find((r) => /Ангар/.test(r.textContent)), upRow = rowsEl().find((r) => /Перенос: упаковка/.test(r.textContent));
    upRow.querySelector("input").click();
    ok(await until(() => /Выбрано: 2/.test(text(modal().querySelector(".dac-cnt")))), "упаковку снял: выбрано 2 («Цех» и «Ангар»)");
    btnIn(modal(), "Показать план").click();
    ok(await until(() => btnIn(modal(), "Применить (")), "открылся план переноса");
    const blocks = [...modal().querySelectorAll(".dac-h")].map((h) => text(h));
    ok(blocks.length === 3 || blocks.length === 2, "блоки плана: " + blocks.join(" | "));
    const planText = text(modal());
    ok(/Что считать тревогой/.test(planText) && !/Виды тревог/.test(planText) && !/нет → motion|нет motion/.test(planText), "план: «Что считать тревогой» словами, а не кодом события: " + (planText.match(/Что считать тревогой[^|]{0,60}/) || [""])[0]);
    ok(/Пропущено/.test(planText), "в плане есть строка «Пропущено» с причиной");
    const hgBlock = [...modal().querySelectorAll(".dac-h")].find((h) => /ангар/i.test(h.textContent));
    const hgSkip = text(hgBlock?.parentElement.querySelector(".dac-skip") || hgBlock?.nextElementSibling?.nextElementSibling || "");
    const skipAll = [...modal().querySelectorAll(".dac-skip")].map((e) => text(e)).join(" || ");
    ok(/нейросеть|Нейросеть/.test(skipAll) && /декодер|Декодер/.test(skipAll), "у сервера «Ангар» нейросеть и декодер пропущены с причиной: " + skipAll);
    const sbBefore = await props(sb), hgBefore = await props(hg);
    await goPlan("Применить (");
    const sbAfter = await props(sb), hgAfter = await props(hg);
    const skips = reportRows().filter((x) => x.o.state === "skip");
    ok(skips.some((x) => x.o.n.id === hg && /нейросеть/i.test(x.o.msg) && /декодер/i.test(x.o.msg)), "отчёт называет пропущенное у «Ангара» с причиной: " + skips.map((x) => x.o.msg).join(" || "));
    ok(bq.fail === 0 && bq.ok === 2, "пропуск — не отказ: применено 2, не удалось 0");
    ok(sbAfter.neuralNet?.file === MODELS + "person_v3.ann" && sbAfter.neuralNet?.processor === "gpu" && sbAfter.decoder === "gpu", "«Цех»: файл, процессор и декодер перенесены: " + JSON.stringify([sbAfter.neuralNet, sbAfter.decoder]));
    ok(sbAfter.sensitivity === 33, "«Цех»: чувствительность (группа «Условия») перенесена");
    ok(!hgAfter.neuralNet?.file && hgAfter.decoder !== "gpu", "«Ангар»: нейросеть и декодер не перенесены (на сервере нет GPU): " + JSON.stringify([hgAfter.neuralNet, hgAfter.decoder]));
    ok(hgAfter.sensitivity === 33, "«Ангар»: остальное (чувствительность) перенесено");
    await undo(async () => same(await props(sb), sbBefore) && same(await props(hg), hgBefore), "перенос");
  });

  // ── C16: план и сервер говорят одно; черновик получателя и чужая правка (ревью прототипа 157) ──
  await section("C16, ревью", async () => {
    const [sb] = R, src0 = await props(NEURAL);
    // Окно рисуется заново после каждой галочки: строку ищем каждый раз
    const only = (f) => { for (let i = 0; i < modal().querySelectorAll(".cp-group input").length; i++) { const b = modal().querySelectorAll(".cp-group input")[i]; if (b.checked !== f(text(b.closest(".cp-group")))) b.click(); } };
    const pickOne = async (re) => { [...modal().querySelectorAll(".cp-pick")].find((x) => re.test(x.textContent)).querySelector("input").click(); await until(() => /Выбрано: 1/.test(text(modal().querySelector(".dac-cnt")))); };
    // Ключ, которого у источника нет, у получателя уходит: сервер сливает объекты
    await patch(NEURAL, { neuralNet: { file: null, processor: "cpu" }, decoder: null, scanWindow: { width: 960, height: 540 } });
    await patch(sb, { neuralNet: { file: MODELS + "person_v3.ann", processor: "gpu" }, scanWindow: { width: 800, height: 600, stepWidth: 100 } });
    await sleep(400);
    const src = await props(NEURAL), was = await props(sb);
    // Неприменённый черновик получателя: порог поменяли в окне и ушли
    await open(sb);
    const rf = secOf("neuralFilter") || main(), sw = secOf("scanWindow");
    ok(!!sw && !!rf, "у получателя есть сканирующее окно");
    const st = main().querySelector('[data-dfx-sw="scanWindow.stepHeight"]');
    st.value = "77"; st.dispatchEvent(new Event("input", { bubbles: true }));
    ok(dfxDirty(detNodeOf(sb)), "у получателя есть неприменённая правка");
    await open(NEURAL);
    await viaMenu("Применить к другим");
    ok(await until(() => modal().querySelectorAll(".cp-pick").length >= 2), "список получателей прочитан");
    only((t) => /Нейросеть и процессор|Зоны и размеры/.test(t));
    await pickOne(/Сброс: цех/);
    btnIn(modal(), "Показать план").click();
    ok(await until(() => btnIn(modal(), "Применить (")), "план открылся");
    const plan = planRows();
    ok(plan.some((x) => /Сканирующее окно/.test(x)), "в плане есть сканирующее окно: " + plan.join(" / "));
    await goPlan("Применить (");
    const now = await props(sb);
    ok(now.scanWindow.width === 960 && !now.scanWindow.stepWidth, "лишний шаг получателя убран, как в плане: " + JSON.stringify(now.scanWindow));
    ok(!now.neuralNet?.file, "свой файл получателя убран: у источника стандартная нейросеть: " + JSON.stringify(now.neuralNet));
    ok(same(now.zone, src.zone), "зона получателя — как у источника");
    ok(dfxCur(detNodeOf(sb)).scanWindow?.stepHeight === 77, "неприменённая правка получателя осталась в черновике: " + JSON.stringify(dfxCur(detNodeOf(sb)).scanWindow));
    ok(dfxCur(detNodeOf(sb)).scanWindow?.width === 960, "остальные ключи черновика взяли новые значения сервера");
    await undo(async () => same(await props(sb), was), "перенос объектов");
    dfxDrop(sb);
    // Правка, которая пришла после плана: сервер отклоняет операцию, а не затирает её
    await open(NEURAL);
    await viaMenu("Применить к другим");
    ok(await until(() => modal().querySelectorAll(".cp-pick").length >= 2), "список получателей прочитан ещё раз");
    only((t) => /Условия и пороги/.test(t));
    await patch(NEURAL, { sensitivity: 34 });
    await pickOne(/Сброс: цех/);
    btnIn(modal(), "Показать план").click();
    ok(await until(() => btnIn(modal(), "Применить (")), "второй план открылся");
    await patch(sb, { sensitivity: 91 });
    await sleep(400);
    await goPlan("Применить (");
    ok((await props(sb)).sensitivity === 91, "чужая правка после плана не затёрта: " + (await props(sb)).sensitivity);
    ok(bq.fail > 0, "отчёт называет отказ");
    closeBulkModal();
    await patch(NEURAL, { scanWindow: null, decoder: src0.decoder, neuralNet: src0.neuralNet, sensitivity: src0.sensitivity });
    await sleep(300);
  });

  // ── Черновик объекта: чужая правка другого ключа остаётся ──
  await section("черновик по ключам", async () => {
    const face = (await detOf("faceVA"))[0].uid, was = (await props(face)).liveness;
    await patch(face, { liveness: { algorithm: "photo1", threshold: 30 } });
    await sleep(300);
    await open(face);
    dfxSet(face, "liveness.threshold", 55);
    await patch(face, { liveness: { algorithm: "photo2" } });
    ok(await until(() => dfxCur(detNodeOf(face)).liveness?.algorithm === "photo2"), "алгоритм в черновике — новый с сервера");
    const p = dfxPatch(detNodeOf(face)).liveness;
    ok(same(p, { threshold: 55 }), "в правке только порог: " + JSON.stringify(p));
    dfxDrop(face);
    await patch(face, { liveness: was === undefined ? null : { algorithm: null, threshold: null, ...was } });
    await sleep(200);
  });

  // ── C18: лица, номера, страны, фильтр повторов ──
  await section("C18", async () => {
    const face = (await detOf("faceVA"))[0]?.uid, lpr = (await API.get("/units", { implements: "vms.detector/1", limit: 500 })).items.find((u) => u.properties.detectorKind === "lpr" && !u.properties.builtin)?.uid;
    ok(!!face && !!lpr, "в наборе есть детектор лиц и детектор номеров");
    // Живость лица
    await open(face);
    ok(!!secOf("liveness") && !!secOf("faceAttributes") && !!secOf("repeatFilter") && !secOf("countries"), "у детектора лиц: живость, атрибуты, фильтр повторов; стран нет");
    const alg = secOf("liveness").querySelector("select");
    const algNow = (await props(face)).liveness?.algorithm || "none";
    const algOpts = [...alg.options].map((o) => o.value);
    const algNew = algOpts.find((v) => v !== algNow && v !== "none");
    setSel(alg, algNew);
    ok(await until(() => secOf("liveness").querySelector("[data-dfx='liveness.threshold']") || algNew === "none"), "алгоритм выбран: появился порог живости");
    const rows = await applyWin(face);
    ok(rows.some((r) => /Живость лица: алгоритм/.test(r)), "строка плана «Живость лица: алгоритм»: " + rows.join(" / "));
    ok((await props(face)).liveness?.algorithm === algNew, "на сервере liveness.algorithm = " + algNew);
    // Фильтр повторов
    const rf = secOf("repeatFilter").querySelector(".sw");
    const rfBefore = !!(await props(face)).repeatFilter?.enabled;
    rf.click();
    const rows2 = await applyWin(face);
    ok(rows2.some((r) => /Фильтр повторов/.test(r)), "строка плана «Фильтр повторов»: " + rows2.join(" / "));
    ok(!!(await props(face)).repeatFilter?.enabled === !rfBefore, "на сервере repeatFilter.enabled изменён");
    // Возраст и пол (switch) и подпись «Включён»
    ok(/Не повторять событие/.test(text(secOf("repeatFilter").querySelector(".dw-swl"))), "переключатель фильтра повторов называется по действию: «Не повторять событие»");
    ok(!!secOf("repeatFilter").querySelector(".dw-swl + .dw-help"), "подсказка переключателя — под ним, не в его строке");

    // Номера: страны
    await patch(lpr, { countries: ["DD", "RU"] });
    await sleep(300);
    await open(lpr);
    ok(!!secOf("countries"), "у детектора номеров есть раздел «Страны номеров»");
    const list = () => [...secOf("countries").querySelectorAll(".dfx-c")];
    const codes = () => list().map((l) => text(l.querySelector("small")));
    ok(codes().includes("DE"), "страна DE в списке");
    ok(!codes().includes("DD") || list().find((l) => text(l.querySelector("small")) === "DD" && /код вне списка ISO/.test(l.textContent)), "DD — не страна: только как сохранённый код «код вне списка ISO»");
    ok(!["VD", "RH", "YD", "NH", "BU", "AN", "EU", "EZ", "QO", "IC", "DG"].some((c) => codes().includes(c)), "устаревших кодов и не стран в списке нет");
    const dd = list().find((l) => text(l.querySelector("small")) === "DD");
    ok(!!dd && dd.querySelector("input").checked, "сохранённый DD показан отмеченным");
    ok(list()[0] === dd || list()[1] === dd || list().slice(0, 2).some((l) => l.querySelector("input").checked), "выбранные страны — вверху списка");
    const order0 = codes().join();
    dd.querySelector("input").click();
    const de = list().find((l) => text(l.querySelector("small")) === "DE");
    de.querySelector("input").click();
    ok(await until(() => text(secOf("countries").querySelector("[data-dfx-cn]")) === "2"), "выбрано 2 (RU и DE)");
    ok(codes().join() === order0, "щелчок по галочке порядок строк не меняет");
    const rows3 = await applyWin(lpr);
    ok(codes().join() === order0, "после «Применить» порядок строк тот же");
    ok(rows3.some((r) => /Страны номеров/.test(r)), "строка плана «Страны номеров»: " + rows3.join(" / "));
    const cs = (await props(lpr)).countries;
    ok(Array.isArray(cs) && cs.includes("DE") && cs.includes("RU") && !cs.includes("DD"), "на сервере DE и RU, DD снят: " + JSON.stringify(cs));
    // Поиск страны
    const qi = secOf("countries").querySelector(".dfx-cq input");
    qi.value = "герман"; qi.dispatchEvent(new Event("input", { bubbles: true }));
    ok(await until(() => codes().includes("DE") && codes().length < 5), "поиск «герман» находит Германию");
  });

  // ── CX2: видимость разделов, файлы и процессор ──
  await section("CX2", async () => {
    const who = async (kind) => (await detOf(kind))[0]?.uid;
    const pose = await who("pose"), stopped = await who("stoppedObject");
    const counter = await make(CAM_SB, "Нейросчётчик: проверка", { analyticsKind: "neuralCounter" });
    await until(() => true); await sleep(300);
    const table = [["neural", NEURAL, true, true], ["pose", pose, true, true], ["neuralCounter", counter, true, false], ["stoppedObject", stopped, true, false], ["tracker", TRK, false, true]];
    for (const [k, uid, nn, nf] of table) {
      if (!uid) { ok(false, `в наборе нет детектора ${k}`); continue; }
      await open(uid);
      const secs = [...main().querySelectorAll("[data-dfx-nn]")].map((e) => e.dataset.dfxNn);
      ok(secs.includes("neuralNet") === nn && secs.includes("neuralFilter") === nf, `${k}: «Нейросеть» ${nn ? "есть" : "нет"}, «Нейрофильтр» ${nf ? "есть" : "нет"} (на странице: ${secs.join(",") || "—"})`);
    }
    // Детектор поз: выбора «Что ищет нейросеть» нет; у нейротрекера со стандартной нейросетью он есть
    await open(pose);
    ok(!main().querySelector('[data-dfx="neuralNet.standard"]'), "у детектора поз нет выбора «Что ищет нейросеть»");
    await patch(NEURAL, { neuralNet: null, decoder: null });
    await sleep(300);
    await open(NEURAL);
    ok(!!main().querySelector('[data-dfx="neuralNet.standard"]'), "у нейросетевого трекера со стандартной нейросетью выбор «Что ищет нейросеть» есть");
    // Файл с сервера: выбор из списка, процессор, отказ по процессору
    const fileSel = main().querySelector('[data-dfx="neuralNet.file"] select.nn-sel');
    ok(!!fileSel && [...fileSel.options].some((o) => o.value === MODELS + "vehicle_v2.ann"), "список файлов — ответ сервера (neural.listModels)");
    const fs2 = main().querySelector('[data-dfx="neuralNet.file"] select.nn-sel');
    setSel(fs2, MODELS + "vehicle_v2.ann");
    const proc = main().querySelector('[data-dfx="neuralNet.processor"] select');
    ok(await until(() => main().querySelector("[data-dfx-card]")), "выбран файл: карточка файла показана");
    setSel(proc, "cpu");
    ok(await until(() => main().querySelector("[data-dfx-err]")), "файл только для GPU или NPU, процессор CPU: консоль показывает отказ");
    const was = bq, v0 = (await unit(NEURAL)).version;
    btnIn(document.getElementById("cardFoot"), "Показать план")?.click();
    ok(await until(() => modal()?.querySelector(".bk-table")), "план открылся");
    modal().querySelector(".btn.pri").click();
    ok(await until(() => /работает только|процессор/i.test(document.getElementById("tt")?.textContent || "")), "«Применить» при отказе по процессору не пускает: " + text(document.getElementById("tt")));
    await sleep(300);
    ok(bq === was && (await unit(NEURAL)).version === v0, "операции нет, объект на сервере не менялся");
    setSel(main().querySelector('[data-dfx="neuralNet.processor"] select'), "gpu");
    ok(await until(() => !main().querySelector("[data-dfx-err]")), "процессор GPU подходит файлу: отказа нет");
    const rows = await applyWin(NEURAL);
    ok(rows.some((r) => /Файл нейросети/.test(r)) && rows.some((r) => /Процессор нейросети/.test(r)), "строки плана: файл и процессор нейросети: " + rows.join(" / "));
    const nn = (await props(NEURAL)).neuralNet;
    ok(nn?.file === MODELS + "vehicle_v2.ann" && nn?.processor === "gpu", "на сервере файл vehicle_v2.ann и процессор gpu: " + JSON.stringify(nn));
    // Нейрофильтр: файл обязателен
    await open(NEURAL);
    const nfSw = main().querySelector('[data-dfx="neuralFilter.enabled"] .sw');
    nfSw.click();
    ok(await until(() => main().querySelector('[data-dfx-nn="neuralFilter"] [data-dfx-err]')), "нейрофильтр без файла: консоль просит выбрать файл");
    setSel(main().querySelector('[data-dfx="neuralFilter.file"] select.nn-sel'), MODELS + "neurofilter_lite.ann");
    ok(await until(() => !main().querySelector('[data-dfx-nn="neuralFilter"] [data-dfx-err]')), "файл нейрофильтра выбран: отказа нет");
    await applyWin(NEURAL);
    const nf = (await props(NEURAL)).neuralFilter;
    ok(nf?.enabled === true && nf?.file === MODELS + "neurofilter_lite.ann", "на сервере нейрофильтр включён с файлом: " + JSON.stringify(nf));
  });

  // ── F205: сканирующее окно ──
  await section("F205", async () => {
    await open(NEURAL);
    ok(!!secOf("scanWindow"), "у нейротрекера есть «Сканирующее окно»");
    const sw0 = !!(await props(NEURAL)).scanWindow;
    secOf("scanWindow").querySelector(".sw").click();
    ok(await until(() => secOf("scanWindow").querySelector("[data-dfx-sw='scanWindow.width']")), "включено: поля размера окна появились");
    ok(/Окон на кадре/.test(text(secOf("scanWindow"))), "показано число окон на кадре");
    const wInp = secOf("scanWindow").querySelector("[data-dfx-sw='scanWindow.width']"), hInp = secOf("scanWindow").querySelector("[data-dfx-sw='scanWindow.height']");
    secOf("scanWindow").querySelector('[data-dfx-win="6"]').click();
    ok(await until(() => /Окон на кадре: 6/.test(text(secOf("scanWindow")))), "кнопка «6 окон» даёт 6 окон на кадре");
    const sInp = secOf("scanWindow").querySelector("[data-dfx-sw='scanWindow.stepWidth']");
    const w = +secOf("scanWindow").querySelector("[data-dfx-sw='scanWindow.width']").value;
    sInp.value = String(w + 100); sInp.dispatchEvent(new Event("input", { bubbles: true }));
    ok(await until(() => secOf("scanWindow").querySelector(".dfx-err")), "шаг больше окна: ошибка у поля");
    const was = bq;
    btnIn(document.getElementById("cardFoot"), "Показать план")?.click();
    ok(await until(() => modal()?.querySelector(".bk-table")), "план открылся");
    modal().querySelector(".btn.pri").click();
    ok(await until(() => /Шаг/.test(document.getElementById("tt")?.textContent || "")), "с ошибкой шага «Применить» не пускает: " + text(document.getElementById("tt")));
    ok(bq === was, "операции нет");
    const step = () => secOf("scanWindow").querySelector("[data-dfx-sw='scanWindow.stepWidth']");
    step().value = ""; step().dispatchEvent(new Event("input", { bubbles: true }));
    ok(await until(() => !secOf("scanWindow").querySelector(".dfx-err")), "шаг очищен: ошибки нет");
    const rows = await applyWin(NEURAL);
    ok(rows.some((r) => /Сканирующее окно/.test(r) && /окон на кадре: \d+/.test(r)), "строка плана «Сканирующее окно» называет число окон на кадре: " + rows.join(" / "));
    const sw = (await props(NEURAL)).scanWindow;
    ok(sw?.width > 0 && sw?.height > 0 && !sw0, "на сервере scanWindow задан: " + JSON.stringify(sw));
    await open(NEURAL);
    secOf("scanWindow").querySelector(".sw").click();
    await applyWin(NEURAL);
    ok(!(await props(NEURAL)).scanWindow, "окно выключено: на сервере scanWindow нет");
  });

  // ── F386: режим мета-детектора ──
  await section("F386", async () => {
    const meta = (await detOf("meta"))[0]?.uid;
    ok(!!meta, "в наборе есть мета-детектор");
    await open(meta);
    const sec = secOf("processor");
    ok(!!sec, "у мета-детектора есть раздел «Режим»");
    const s = sec.querySelector("select");
    const opts = [...s.options].map((o) => o.value + (o.disabled ? "!" : ""));
    const before = (await props(meta)).processor;
    const other = [...s.options].find((o) => !o.disabled && o.value !== (before || "cpu"));
    ok(!!other, "в списке есть другое устройство сервера: " + opts.join(","));
    setSel(s, other.value);
    const rows = await applyWin(meta);
    ok(rows.some((r) => /Режим/.test(r)), "строка плана «Режим»: " + rows.join(" / "));
    ok((await props(meta)).processor === other.value, "на сервере processor = " + other.value);
    ok(!!secOf("processor"), "раздел остаётся");
  });

  // ── F144: вкладка «Автоматизация» только у детектора с событиями ──
  await section("F144", async () => {
    await open(TRK);
    const t1 = [...main().querySelectorAll("[data-dw-ptab]")].map((e) => e.dataset.dwPtab);
    ok(!t1.includes("rules"), "у трекера объектов вкладки «Автоматизация» нет: " + t1.join());
    await open(NEURAL);
    const t2 = [...main().querySelectorAll("[data-dw-ptab]")].map((e) => e.dataset.dwPtab);
    ok(t2.includes("rules"), "у нейросетевого трекера вкладка «Автоматизация» есть: " + t2.join());
    const motion = "30000016-0000-4000-8000-000000000000";
    await open(motion);
    ok([...main().querySelectorAll("[data-dw-ptab]")].some((e) => e.dataset.dwPtab === "rules"), "у движения вкладка «Автоматизация» есть");
  });

  // ── C22: «Лента сработок» из журнала сервера ──
  await section("C22", async () => {
    // Свежий детектор: у него ещё не было «Применить» в окне, ряд «после» пуст
    const DET = await make(CAM_SB, "Сработки: проверка", {});
    await sleep(300);
    await open(DET);
    const live = [...main().querySelectorAll("[data-dw-prev] .dw-seg button")].find((b) => /Лента сработок/.test(b.textContent));
    ok(!!live, "на странице есть вкладка «Лента сработок»");
    live.click();
    ok(await until(() => main().querySelector("[data-dw-prev] [data-dw-strip]")), "лента открыта");
    const n0 = +main().querySelector("[data-dw-strip]").dataset.dwStrip;
    const ev = async () => (await API.raw("POST", "/test/events", { type: "unit.event", deviceId: DET, eventId: "det.triggered" }));
    const r = await ev();
    ok(r.status === 200, "стенд принял событие det.triggered: статус " + r.status);
    ok(await until(() => +main().querySelector("[data-dw-strip]")?.dataset.dwStrip === n0 + 1, 6000), "запись появилась в «Ленте сработок»: было " + n0);
    const j = (await API.get("/journal", { deviceId: DET, deviceMatch: "exact", kind: "det.triggered", limit: 50 })).items;
    ok(j.length >= 1, "журнал сервера хранит сработку детектора: " + j.length);
    // «Сработки до и после новых настроек»
    const cmp = [...main().querySelectorAll("[data-dw-prev] .dw-seg button")].find((b) => /до и после/.test(b.textContent));
    cmp.click();
    ok(await until(() => main().querySelector("[data-dw-cmp]")), "вкладка «до и после» открыта");
    ok(!!main().querySelector("[data-dw-cmp] .dw-k.b1.off"), "до «Применить»: плитка «Новые настройки» пуста");
    // Правка и «Применить»: ряд «после» растёт от событий сервера
    await sleep(2100); // сработка до «Применить» должна быть секундой раньше: журнал сервера точен до секунды
    secOf("scanWindow").querySelector(".sw").click();
    await applyWin(DET);
    ok(await until(() => main().querySelector("[data-dw-cmp] .dw-k.b1:not(.off)") && /Сработки с новыми настройками/.test(text(main().querySelector("[data-dw-cstrip]"))), 6000), "после «Применить» ряд «Новые» показан: " + text(main().querySelector("[data-dw-cstrip]")).slice(0, 120));
    const thumbs = () => main().querySelectorAll("[data-dw-cstrip] .dw-th").length;
    const tile = () => +text(main().querySelector("[data-dw-cmp] .dw-k.b1 .dw-k-v b")) || 0;
    const cnt0 = thumbs(), tile0 = tile();
    ok(cnt0 === 0 && tile0 === 0, `сразу после «Применить» в ряду «после» нет сработок: превью ${cnt0}, плитка ${tile0}`);
    await ev(); await ev();
    ok(await until(() => thumbs() === cnt0 + 2, 6000), "две новых сработки пополнили ряд «Сработки с новыми настройками»: было " + cnt0 + ", стало " + thumbs());
    ok(await until(() => tile() === tile0 + 2, 6000), "плитка «Новые настройки» растёт вместе с рядом: " + tile());
  });

  if (stand) apiKeys.forEach((k) => { API[k] = apiOrig[k]; });
});
}
