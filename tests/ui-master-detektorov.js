/* Сценарии интерфейса: мастер «Добавить детекторы», группа 3 раздела det (пробелы F127, F146, F138, C25, F152, F142, F387):
   вид по умолчанию «Движение», поток камеры и повтор на шаге «Что создать», причины в столбце камер («уже есть», «будет ещё
   один: 2 из 10», «предел N из N», «мешает «…»»), поток в теле создания и в плане, форма свойств по схеме семейства,
   маскирование по людям, правило ONVIF Profile M в мастере и в окне детектора.
   Страница: index.html (перенесено из прототипа 147). На странице без этих функций проверять нечего.
   Запуск: python3 tools/check_ui.py tests/ui-master-detektorov.js */
with (appScope) {
UiCheck(async ({ ok, until }) => {
  let has = false;
  try { has = typeof dcStreamSet === "function" && typeof dcFormInfo === "function"; } catch (e) { has = false; }
  if (!has) { ok(true, "на этой странице нет потока и формы свойств в мастере детекторов: проверять нечего"); return; }
  const KEY = "cfg.detCreate";
  const box = () => document.querySelector("#bmodal.open .dc-box");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const fire = (el, v) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
  const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); };
  const dets = (cam) => camDetectors(cam);
  // Строка вида в списке: радиокнопка по имени строки
  const kindRow = (name) => [...box().querySelectorAll(".cp-det")].find((l) => l.querySelector(".cp-det-nm")?.firstChild?.textContent.trim() === name);
  const pickKind = async (name) => { const r = kindRow(name); if (!r) return false; r.querySelector("input").click(); await wait(80); return true; };
  const camRow = (c) => [...box().querySelectorAll(".cp-row")].find((l) => l.querySelector(".cp-name")?.textContent.includes(locName(c)));
  const note = (c) => camRow(c)?.querySelector(".cp-note");
  const reopen = async () => {
    dcDrop(); closeBulkModal(); localStorage.removeItem(KEY);
    detCreateOpen();
    await until(() => dc && dc.ready);
    await wait(50);
  };
  const CAM = (id) => detCams().find((c) => c.id.startsWith(id));
  localStorage.removeItem(KEY);
  goApp("hw");
  setSlice("det");

  // Подписи видов: значение, которого нет в словаре консоли, берёт подпись из схемы вида (C25)
  await reopen();
  ok(DET_TYPES.includes("Маскирование по людям") && !DET_TYPES.includes("privacy"), "вид privacy подписан «Маскирование по людям», не кодом: " + DET_TYPES.join(", "));
  ok(DET_KIND_CODE["Маскирование по людям"] === "privacy", "создание по подписи находит код privacy");
  ok(!!kindRow("Маскирование по людям"), "строка «Маскирование по людям» есть в списке видов");
  ok(!!kindRow("Распознавание ТС RR"), "семейство «Распознавание ТС RR» есть в списке видов (F152)");
  ok(/vehicle\.recognized|Распознавание|Номер|ТС/.test(kindRow("Распознавание ТС RR")?.textContent || ""), "под строкой — события семейства");

  // F127: вид по умолчанию — «Движение»
  ok(dc.items.size === 1 && dc.items.has("s:Движение"), "при открытии без фильтра выбран «Движение»: " + [...dc.items]);
  ok(kindRow("Движение")?.querySelector("input").checked, "радиокнопка «Движение» отмечена");

  // F127: поток камеры — у серверного вида, у встроенного вместо поля текст
  const sel = () => document.getElementById("dcStream");
  ok(!!sel(), "у серверного вида есть поле «Поток камеры»");
  ok([...sel().options].map((o) => o.textContent).join("|") === "Основной|Второй", "варианты — имена потоков камеры: " + [...sel().options].map((o) => o.textContent).join("|"));
  ok(/Детектор разбирает этот поток\. Второй поток меньше/.test(box().querySelector(".dc-wo-f .cs-hint")?.textContent || ""), "подсказка под полем потока");
  const tplMotion = dc._tpl.find((t) => t.key === "t:tmpl.motion");
  ok(await pickKind(tplMotion.o.name), "строка встроенного «" + tplMotion.o.name + "» есть");
  ok(!sel(), "у встроенного вида поля потока нет");
  ok(/Встроенный детектор работает на камере\. Поток выбирать не нужно\./.test(box().querySelector(".dc-wo")?.textContent || ""), "вместо поля — текст про встроенный детектор");
  // Предел вида 1 — переключателя нет: мастер для одной камеры, где detectorLimits называет «Оставленный предмет» с max 1
  dcDrop(); closeBulkModal(); localStorage.removeItem(KEY);
  detCreateOpen(CAM("30000013").id);
  await until(() => dc && dc.ready);
  await wait(50);
  ok(await pickKind("Оставленный предмет"), "строка «Оставленный предмет» есть в мастере камеры");
  ok(!box().querySelector(".dc-wo .sw"), "у вида с пределом 1 переключателя повтора нет");
  // Проход за человека 2026-12-10: на одной камере вид, который уже есть, помечен, и повтор включается сам
  const motionHave = dcSameN(CAM("30000013"), "s:Движение", camDetectors(CAM("30000013"))), motionAll = dcSameN(CAM("30000013"), "s:Движение", camDetectors(CAM("30000013")), true);
  const motionTxt = motionAll === motionHave ? "уже есть: " + motionAll : "уже есть: " + motionAll + ", на потоке «Основной»: " + motionHave;
  // Прототип 152: за счётом может идти описание вида через « · »
  ok(motionHave > 0 && (kindRow("Движение")?.querySelector("small")?.textContent || "").split(" · ")[0] === motionTxt, "строка «Движение» говорит «" + motionTxt + "»: " + (kindRow("Движение")?.querySelector("small")?.textContent || ""));
  await pickKind("Движение");
  ok(box().querySelector(".dc-wo .sw")?.getAttribute("aria-checked") === "true", "выбор вида, который уже есть, включает «Создать ещё один»");
  const swOn = () => box().querySelector(".dc-wo .sw")?.getAttribute("aria-checked") === "true";
  dcStreamSet(1); await wait(50);
  if (!dcSameN(CAM("30000013"), "s:Движение", camDetectors(CAM("30000013")))) {
    await pickKind("Пересечение линии"); await pickKind("Движение");
    ok(!swOn(), "на потоке без такого детектора повтор выключен");
    dcStreamSet(0); await wait(50);
    ok(swOn(), "смена потока на поток, где вид уже есть, включает повтор");
    dcAgain(); dcStreamSet(1); dcStreamSet(0); await wait(50);
    ok(!swOn(), "повтор, который выключил человек, смена потока не включает");
    dcAgain(); await wait(50);
  } else { ok(true, "на втором потоке «Главного входа» тоже есть «Движение»: проверку смены потока пропускаем"); dcStreamSet(0); await wait(50); }
  const tvRow = kindRow(DET_AK.faceTV), tvWhy = tvRow?.querySelector("small")?.textContent || "";
  ok(!!tvRow && tvRow.querySelector("input").disabled && /^Нельзя\sвместе\sс\s«.+»:\sна\sсервере\sуже\sработает\s\d+\sдетектор\S*\.\sКамер[аы]:\s«Главный\sвход»/.test(tvWhy) && !!tvRow.querySelector(".dc-go"), "причина у «" + DET_AK.faceTV + "» называет камеру и даёт кнопку: " + tvWhy);
  ok(!tvRow.querySelector("label .dc-go"), "кнопка — рядом с подписью, не внутри <label>");
  // «Создать» встаёт туда же, где была «Далее»: «Правило» и «Проверка» одного размера
  const priAt = () => { const b = [...box().querySelectorAll(".btn.pri")].pop().getBoundingClientRect(); return Math.round(b.right) + "," + Math.round(b.top); };
  const ruleI = dcSteps().findIndex((x) => x.k === "rule");
  dcStepGo(ruleI); await wait(400);
  const atRule = priAt();
  dcStepGo(ruleI + 1); await wait(400);
  ok(priAt() === atRule, "кнопка подвала на шагах «Правило» и «Проверка» на одном месте: " + atRule + " и " + priAt());
  // Прототип 152: ссылка «Изменить» — у заголовка «Правило по событию»
  const chg = [...box().querySelectorAll("button.lk")].find((x) => x.textContent === "Изменить правило" || (x.textContent === "Изменить" && x.closest(".dc-sec-act")));
  ok(!!chg && /Консоль создаст это правило вместе с детекторами\./.test(box().textContent), "«Проверка» говорит о новом правиле и даёт «Изменить правило»");
  chg?.click(); await wait(100);
  ok(dcStepKey() === "rule", "«Изменить правило» ведёт на шаг «Правило»");
  // Подробный вид правила: «Проверка» после него того же размера
  dcRuleAdv(true); await wait(400);
  const atAdv = priAt();
  dcStepGo(ruleI + 1); await wait(400);
  ok(priAt() === atAdv, "в подробном виде правила кнопка подвала на «Правило» и «Проверка» на одном месте: " + atAdv + " и " + priAt());
  dcRuleAdv(false); await wait(50);
  // Мастер одной камеры: недоступный вид пишет причину под именем, а не только в подсказке (проход за человека, F387)
  dcDrop(); closeBulkModal(); localStorage.removeItem(KEY);
  detCreateOpen(CAM("30000044").id);
  await until(() => dc && dc.ready);
  await wait(50);
  const vaRow = kindRow(DET_AK.faceVA), vaWhy = vaRow?.querySelector("small")?.textContent || "";
  ok(!!vaRow && vaRow.querySelector("input").disabled && /^мешает «.+» — выключите его$/.test(vaWhy), "«" + DET_AK.faceVA + "» на Складе офиса недоступен, причина под именем: " + vaWhy);
  const vaGo = vaRow?.querySelector(".dc-go");
  ok(!!vaGo && /^Открыть «.+»$/.test(vaGo.textContent), "у причины есть кнопка к мешающему детектору: " + (vaGo?.textContent || ""));
  vaGo?.click(); await wait(300);
  ok(!document.querySelector("#bmodal.open .dc-box") && !!document.querySelector(".dw-sec"), "кнопка закрывает мастер и открывает окно детектора");
  // Камера без detectorLimits — предела нет, как на сервере: в общем мастере переключатель есть
  await reopen();
  await pickKind("Оставленный предмет");
  ok(!!box().querySelector(".dc-wo .sw"), "камеры без detectorLimits — предела нет, переключатель есть");
  await pickKind("Движение");
  const sw = () => box().querySelector(".dc-wo .sw");
  ok(!!sw() && sw().getAttribute("aria-checked") === "false", "у вида с пределом больше 1 переключатель есть и выключен");
  ok(/Сервер разрешает до \d+ таких детекторов на поток камеры\./.test(box().querySelector(".dc-wo-sw .cs-hint")?.textContent || ""), "подсказка называет предел");
  await pickKind("Маскирование по людям");
  ok(/Сервер разрешает сколько угодно таких детекторов на поток камеры\./.test(box().querySelector(".dc-wo-sw .cs-hint")?.textContent || ""), "предел 0 — «сколько угодно»");

  // F138, F387: причины в столбце камер
  const glav = CAM("30000013"), park = CAM("30000038"), sklad = CAM("30000044");
  ok(!!glav && !!park && !!sklad, "камеры набора: Главный вход, Парковка, Склад офиса");
  await pickKind("Движение");
  dcStepGo(1); await wait(80);
  ok(note(glav)?.textContent === "уже есть", "повтор выключен: «уже есть» — " + note(glav)?.textContent);
  dcStepGo(0); await wait(50);
  sw().click(); await wait(80);
  ok(sw().getAttribute("aria-checked") === "true" && dc.again === true, "щелчок включает переключатель повтора");
  dcStepGo(1); await wait(80);
  ok(/^будет ещё один: \d+ из \d+$/.test(note(glav)?.textContent || ""), "повтор включён: «будет ещё один: 2 из 10» — " + note(glav)?.textContent);
  // Предел встроенного шаблона tmpl.motion на Парковке — 2, там уже два
  dcStepGo(0); await wait(50);
  await pickKind(tplMotion.o.name);
  ok(!!sw(), "у встроенного вида с пределом 2 переключатель есть");
  ok(sw().getAttribute("aria-checked") === "false", "при смене вида повтор выключен");
  dcStepGo(1); await wait(80);
  ok(note(park)?.textContent === "уже есть", "Парковка: два tmpl.motion, повтор выключен — «уже есть»");
  dcStepGo(0); await wait(50);
  sw().click(); await wait(80);
  dcStepGo(1); await wait(80);
  ok(note(park)?.textContent === "предел 2 из 2", "Парковка: «предел 2 из 2» — " + note(park)?.textContent);
  ok(camRow(park).querySelector("input").disabled, "камера на пределе недоступна для выбора");
  // Конфликт встроенного с серверным: Склад офиса — встроенный «Лица», серверный «Лица VA» мешает ему
  dcStepGo(0); await wait(50);
  const faceName = DET_AK.faceVA;
  ok(await pickKind(faceName), "строка «" + faceName + "» есть");
  dcStepGo(1); await wait(80);
  const n1 = note(sklad);
  ok(/^мешает «.+» — выключите его$/.test(n1?.textContent || ""), "серверный вид, на камере включён встроенный «Лица»: " + n1?.textContent);
  ok(/Встроенный детектор «.+» на этой камере не работает вместе с этим детектором\. Выключите один из них/.test(n1?.dataset.tip || ""), "подсказка строки называет встроенный детектор: " + n1?.dataset.tip);
  // Обратное направление: встроенный шаблон со списком serverConflicts, на камере включён серверный детектор из списка
  const face = dc._tpl.find((t) => t.key === "t:tmpl.face");
  const fakeCam = { ...glav, detectorOptions: [{ ...face.o, serverConflicts: [DET_KIND_CODE.Движение] }] };
  ok(dcClash(fakeCam, "t:tmpl.face", [{ kind: "Движение", enabled: true, name: "Мой детектор", id: "x" }])?.who === "Мой детектор", "встроенный с serverConflicts мешает включённому серверному из списка");

  // F127: поток в теле создания и в плане
  await reopen();
  const free = detCams().find((c) => !dcWhy(c, "s:Движение") && c.streams?.length > 1);
  ok(!!free, "есть камера без детектора движения и с двумя потоками");
  fire(sel(), "1"); await wait(50);
  ok(dc.streamNo === 1 && sel().value === "1", "выбор «Второй» держится в мастере");
  dcStepGo(1); await wait(80);
  camRow(free).querySelector("input").click(); await wait(80);
  ok(dc.cams.has(free.id), "камера отмечена щелчком");
  ok(dcCreateBody("s:Движение", free, dc._tpl, null).stream === free.streams[1].id, "тело создания несёт stream второго потока: " + dcCreateBody("s:Движение", free, dc._tpl, null).stream);
  dcStepGo(0); await wait(50);
  await pickKind(tplMotion.o.name);
  ok(!("stream" in dcCreateBody("t:tmpl.motion", CAM("30000121") || free, dc._tpl, null)), "у встроенного тела нет stream");
  await pickKind("Движение");
  dcStepGo(4); await wait(80);
  ok(/Поток/.test(box().querySelector(".bk-table thead")?.textContent || ""), "в плане есть столбец «Поток»");
  ok([...box().querySelectorAll(".bk-table tbody tr")].some((r) => r.cells[3]?.textContent === "Второй"), "в плане у камеры — поток «Второй»");

  // C25: маскирование по людям — части тела и запись маски в архив
  await reopen();
  const maskKey = "s:Маскирование по людям";
  await pickKind("Маскирование по людям");
  const mcam = detCams().find((c) => !dcWhy(c, maskKey));
  dcStepGo(1); await wait(50); camRow(mcam).querySelector("input").click(); await wait(50);
  dcStepGo(2); await wait(150);
  const chips = [...box().querySelectorAll(".dc-set .dw-chip")];
  ok(chips.map((c) => c.textContent.trim()).join("|") === "Голова|Плечи|Предплечья|Кисти|Туловище|Бёдра|Голени|Ступни", "8 чипов частей тела: " + chips.map((c) => c.textContent.trim()).join("|"));
  // Подпись чипа — та же, что в схеме вида и в итоге «Проверки» (проход за человека: на чипе было «Тело», в итоге «Туловище»)
  const mpLab = (await API.raw("GET", "/kinds/det")).body.schema.properties.maskParts.items["x-enum-labels"];
  const mpCodes = ["head", "shoulders", "forearms", "hands", "body", "hips", "shins", "feet"];
  ok(chips.every((c, i) => c.textContent.trim() === mpLab[mpCodes[i]].text), "подписи чипов — из x-enum-labels схемы вида");
  ok(chips.filter((c) => c.classList.contains("on")).map((c) => c.textContent.trim()).join() === "Голова", "по умолчанию выбрана «Голова»");
  ok(/Сервер закрывает выбранные части тела у каждого человека в кадре\./.test(box().querySelector(".dc-set")?.textContent || ""), "подсказка под чипами");
  ok(Object.keys(dcSetBody(maskKey)).length === 0, "без правок тело не несёт свойств");
  [...box().querySelectorAll(".dc-set .dw-chip")].find((c) => c.textContent.trim() === "Плечи").click(); await wait(50);
  ok(JSON.stringify(dcSetBody(maskKey).maskParts) === '["head","shoulders"]', "щелчок по «Плечи» добавляет часть: " + JSON.stringify(dcSetBody(maskKey)));
  const rec = [...box().querySelectorAll(".dc-set .ln-sw")].find((l) => /Записывать маску в архив/.test(l.textContent)).querySelector(".sw");
  ok(rec.classList.contains("on"), "«Записывать маску в архив» включён по умолчанию");
  rec.click(); await wait(50);
  ok(dcSetBody(maskKey).recordMask === false, "выключатель пишет recordMask: false");
  ok(/Изменено: 2/.test(box().querySelector(".dc-set-ft")?.textContent || ""), "итог «Изменено: 2»: " + box().querySelector(".dc-set-ft")?.textContent);
  box().querySelector(".dc-set-ft button").click(); await wait(100);
  ok(Object.keys(dcSetBody(maskKey)).length === 0, "«Вернуть умолчания» снимает правки");

  // F146: форма по решённой схеме у вида без ручных блоков
  await reopen();
  const dKey = "s:Исчезновение предмета";
  await pickKind("Исчезновение предмета");
  const dcam = detCams().find((c) => !dcWhy(c, dKey));
  dcStepGo(1); await wait(50); camRow(dcam).querySelector("input").click(); await wait(50);
  dcStepGo(2); await wait(150);
  const form = box().querySelector(".dc-set .dc-form");
  ok(!!form && form.children.length > 0, "у «Исчезновения предмета» форма по схеме семейства, полей: " + form?.children.length);
  ok(!/Свойства этого вида задают в окне детектора после создания/.test(box().querySelector(".dc-set").textContent), "текста «задают после создания» нет");
  const numIn = form.querySelector("input[type=number]"), swIn = form.querySelector(".sw");
  ok(!!(numIn || swIn), "в форме есть число или переключатель");
  if (numIn) { typeIn(numIn, String(+numIn.min > 0 ? +numIn.min : 1)); }
  else if (swIn) swIn.click();
  await wait(80);
  ok(Object.keys(dcSetBody(dKey)).length === 1, "изменённое поле уходит в тело создания: " + JSON.stringify(dcSetBody(dKey)));
  ok(/Изменено: \d+/.test(box().querySelector(".dc-set-ft")?.textContent || "") || (numIn && +numIn.value === +numIn.defaultValue), "итог показывает число правок");

  // F388: у дыма и огня — форма семейства (профиль vms.detector/1 1.23)
  await reopen();
  await pickKind("Детектор дыма и огня");
  dcStepGo(1); await wait(50); camRow(detCams().find((c) => !dcWhy(c, "a:fireSmoke"))).querySelector("input").click(); await wait(50);
  dcStepGo(2); await wait(150);
  ok(/Что искать/.test(box().querySelector(".dc-set .dc-form")?.textContent || ""), "у «Детектора дыма и огня» форма по схеме семейства");

  // Прототип 158: «Что искать: Дым» — правило только на дым; предел вида называет сервер до создания
  if (typeof dcNext === "function") {
    const ft = box().querySelector(`[data-sx="fireTarget"]`); ft.value = "smoke"; ft.dispatchEvent(new Event("change", { bubbles: true })); await wait(50);
    const gs = dcGs().map((g) => g.kind);
    ok(gs.length === 1 && gs[0] === "smoke", "«Дым»: событие правила одно — " + gs.join(", "));
    typeIn(box().querySelector('[data-sx="confirmFrames"]'), "2"); await wait(50);
    await dcNext(3);
    ok(dcStepKey() === "zones" && /не меньше 5/.test(box().querySelector(".dc-set .bk-bad")?.textContent || ""), "предел вида: сервер отказал, шаг не сменился: " + (box().querySelector(".dc-set .bk-bad")?.textContent || "нет текста"));
    typeIn(box().querySelector('[data-sx="confirmFrames"]'), "8"); await wait(50);
    ok(!box().querySelector(".dc-set .bk-bad"), "правка поля сняла ошибку");
    await dcNext(3);
    ok(dcStepKey() !== "zones", "верное значение: мастер идёт дальше — " + dcStepKey());
    // Решение владельца 2026-12-14: правила — только на отмеченные события; одно событие — списка нет
    dcStepGo(dcSteps().findIndex((x) => x.k === "rule")); await wait(80);
    ok(!box().querySelector("[data-dc-evs]"), "«Дым»: событие одно — списка событий нет");
    dcFv("a:fireSmoke").fireTarget = undefined; delete dc.fv["a:fireSmoke"].fireTarget; renderDetCreate(); await wait(80);
    const evs = () => [...box().querySelectorAll("[data-dc-evs] input")].map((x) => [x.value, x.checked, x.disabled]);
    ok(JSON.stringify(evs()) === JSON.stringify([["fire", true, false], ["smoke", false, false]]), "дым и огонь: отмечено главное событие — " + JSON.stringify(evs()));
    box().querySelector('[data-dc-evs] input[value="fire"]').click(); await wait(80);
    ok(dcStepKey() === "rule" && !!box().querySelector("[data-dc-evs-none]") && !dcRuleOk(dcGs()), "сняли все — шаг на месте, дальше нельзя, причина видна");
    box().querySelector('[data-dc-evs] input[value="fire"]').click(); await wait(80);
    box().querySelector('[data-dc-evs] input[value="smoke"]').click(); await wait(80);
    ok(dcGs().map((g) => g.kind).join() === "fire,smoke", "отметили второе событие — правил два: " + dcGs().map((g) => g.kind).join());
    box().querySelector('[data-dc-evs] input[value="fire"]').click(); await wait(80);
    ok(dcGs().map((g) => g.kind).join() === "smoke", "сняли первое — правило только на дым");
    dcStepGo(dcSteps().length - 1); await wait(80);
    ok(/дым/i.test(box().textContent) && dcGs().length === 1, "«Проверка» называет отмеченное событие");
  }

  // F146: семейство, для которого сервер не назвал свойства, — текст. В наборе demo такого вида нет: схему без ветки вида отдаёт сценарий
  const detSch = KINDS.get("det").schema, allOf0 = detSch.allOf;
  detSch.allOf = allOf0.filter((a) => a.if?.properties?.analyticsKind?.const !== "fireSmoke");
  try {
  await reopen();
  await pickKind("Детектор дыма и огня");
  const fcam = detCams().find((c) => !dcWhy(c, "a:fireSmoke"));
  dcStepGo(1); await wait(50); camRow(fcam).querySelector("input").click(); await wait(50);
  dcStepGo(2); await wait(150);
  ok(/Сервер не назвал свойства этого вида\. Свойства задают в окне детектора после создания\./.test(box().querySelector(".dc-set")?.textContent || ""), "вид без своих полей: «Сервер не назвал свойства этого вида…»");
  } finally { detSch.allOf = allOf0; }

  // F152: распознавание ТС RR — форма семейства
  await reopen();
  await pickKind("Распознавание ТС RR");
  const rcam = detCams().find((c) => !dcWhy(c, "a:vehicleRR"));
  dcStepGo(1); await wait(50); camRow(rcam).querySelector("input").click(); await wait(50);
  dcStepGo(2); await wait(150);
  ok(box().querySelectorAll(".dc-set .dc-form > div").length > 0, "у «Распознавания ТС RR» форма по схеме семейства");

  // F142: правило ONVIF Profile M — группа в списке, форма по ruleSchema, ruleParams в теле, форма в окне детектора
  await reopen();
  // Прототип 152: группа — одна из групп видов, не обязательно первая
  const pmSec = () => [...box().querySelectorAll(".dc-grp .dc-sec")].find((e) => /Правила ONVIF Profile M/.test(e.textContent));
  ok(!!pmSec(), "группа «Правила ONVIF Profile M» в списке видов");
  ok(/Устройство сообщает, какие правила оно умеет\. Настройки правила задаёт устройство\./.test(pmSec()?.querySelector("small")?.textContent || ""), "подпись группы");
  const pm = dc._tpl.find((t) => t.o.profileM && t.o.template === "tmpl.onvif.cellmotion");
  ok(await pickKind(pm.o.name), "правило «" + pm.o.name + "» есть в группе");
  const gate = CAM("30000121");
  dcStepGo(1); await wait(50); camRow(gate).querySelector("input").click(); await wait(50);
  dcStepGo(2); await wait(150);
  const sy = (f) => box().querySelector(`[data-sy="${f}"]`);
  const sc = pm.o.ruleSchema.properties;
  ok(Object.keys(sc).every((f) => !!sy(f)), "поле на каждое свойство ruleSchema: " + Object.keys(sc).join(", "));
  ok(Object.keys(sc).every((f) => +sy(f).value === sc[f].default && (sc[f].minimum == null || +sy(f).min === sc[f].minimum) && (sc[f].maximum == null || +sy(f).max === sc[f].maximum)), "умолчания и пределы — из схемы");
  typeIn(sy("Sensitivity"), "70"); await wait(80);
  const body = dcCreateBody(pm.key, gate, dc._tpl, null);
  ok(body.ruleParams?.Sensitivity === 70 && body.ruleParams.MinCount === sc.MinCount.default, "ruleParams в теле: все значения формы: " + JSON.stringify(body.ruleParams));
  ok(/Изменено: 1/.test(box().querySelector(".dc-set-ft")?.textContent || ""), "итог «Изменено: 1»");
  dc.rule.mode = "none"; dcStepGo(4); await wait(100);
  ok(/Чувствительность: 70/.test(box().textContent), "план «Проверка» называет изменённое поле правила");
  // «Создать» — кнопка подвала; детектор создан на камере
  const go = [...box().querySelectorAll(".btn.pri")].find((b) => /^Создать/.test(b.textContent.trim()));
  go.click();
  ok(await until(() => dets(find(gate.id).n).some((d) => d.template === "tmpl.onvif.cellmotion" && d.ruleParams?.Sensitivity === 70), 8000), "сервер создал правило с ruleParams");
  const made = dets(find(gate.id).n).find((d) => d.template === "tmpl.onvif.cellmotion");
  detOpen(made.id); await wait(500);
  const ruleSec = [...document.querySelectorAll(".dw-sec")].find((s) => /Настройки правила ONVIF Profile M/.test(s.querySelector("h4")?.textContent || ""));
  ok(!!ruleSec, "в окне встроенного детектора Profile M есть блок «Настройки правила ONVIF Profile M»");
  const mc = document.querySelector('[data-sz="MinCount"]');
  typeIn(mc, "9"); await wait(300);
  ok(/Не применено: 1/.test(document.getElementById("cardFoot")?.textContent || ""), "правка правила уходит в черновик окна: " + document.getElementById("cardFoot")?.textContent);
  ok(dwDiffRows(detNodeOf(made.id)).some((r) => r.label === sc.MinCount.title && r.toT === "9"), "строка плана — «" + sc.MinCount.title + "»: 9");
  ok(dwDetProps(dwC(detNodeOf(made.id)), "motion", detNodeOf(made.id)).ruleParams?.MinCount === 9, "в «Применить» уходит ruleParams");
  // Карточка камеры называет правила Profile M без детектора и кнопку, которой их включают
  ok(/Камера умеет правила ONVIF Profile M: «Rule: LineDetector»\. Чтобы включить правило, нажать «Детектор»\./.test(camDetectorsHtml(find(gate.id).n)), "вкладка «Детекторы» камеры называет правило без детектора");

  // Прототип 150: зону мастера рисует и правит редактор окна детектора (frame.edit карточки vms.detector) — многоугольник
  // щелчками, «+» на стороне, точка тянется мышью; зона уходит в тело создания. На странице без редактора проверять нечего
  let fe = false;
  try { fe = typeof dcZoneMode === "function"; } catch (e) { fe = false; }
  if (fe) {
    await reopen();
    await pickKind("Движение");
    const zcam = detCams().find((c) => !dcWhy(c, "s:Движение"));
    dcStepGo(1); await wait(50); [...box().querySelectorAll(".cp-row input")].filter((x) => x.checked).forEach((x) => x.click()); camRow(zcam).querySelector("input").click(); await wait(50);
    dcStepGo(dcSteps().findIndex((x) => x.k === "zones")); await wait(150);
    const zrow = dcRows().find((x) => x.cam.id === zcam.id);
    const fr = () => box().querySelector("svg[data-dwe]");
    const at = (f) => { const r = fr().getBoundingClientRect(); return { clientX: r.x + r.width * f[0], clientY: r.y + r.height * f[1] }; };
    const mev = (t, f) => new MouseEvent(t, { bubbles: true, cancelable: true, button: 0, detail: 1, ...at(f) });
    const near = (a, b) => Math.abs(a - b) < 0.011;
    ok(!!fr() && dc.draw?.id === zrow.id && dc.draw.shape === "rect", "шаг «Настройка»: кадр с редактором окна детектора, сразу рисуется прямоугольник");
    box().querySelector('[data-zone-shape="rect"]').click(); await wait(80);
    ok(dc.draw?.shape === "rect", "зоны ещё нет: щелчок по выбранной «Прямоугольник» рисование не выключает");
    box().querySelector('[data-zone-shape="polygon"]').click(); await wait(80);
    // Escape бросает недорисованный многоугольник, рисование остаётся
    for (const f of [[0.3, 0.3], [0.4, 0.3]]) { fr().dispatchEvent(mev("mousedown", f)); window.dispatchEvent(mev("mouseup", f)); await wait(40); }
    fr().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await wait(60);
    ok(!!box() && !dcZoneOf(zrow.id) && dc.draw?.shape === "polygon" && !fr().querySelector(".dw-tmp, [data-dwe-geo] circle"), "Escape бросил недорисованный многоугольник, мастер открыт");
    for (const f of [[0.1, 0.2], [0.6, 0.2], [0.5, 0.7]]) { fr().dispatchEvent(mev("mousedown", f)); window.dispatchEvent(mev("mouseup", f)); await wait(40); }
    const close = box().querySelector("[data-zone-close]");
    ok(!!close && !close.disabled, "после трёх точек «Замкнуть» доступна");
    close.click(); await wait(150);
    const zp = () => dcZoneOf(zrow.id)?.points || [];
    ok(dcZoneOf(zrow.id)?.shape === "polygon" && zp().length === 3, "многоугольник из трёх точек нарисован щелчками");
    const tx = [...fr().querySelectorAll(".dw-tx")].map((t) => t.textContent.trim());
    ok(!!fr().querySelector('.dw-a[data-b="z"]') && tx.includes("Зона 1") && ["1", "2", "3"].every((n) => tx.includes(n)) && fr().querySelectorAll('[data-m^="z:"]').length === 3, "как в окне детектора: синяя «Зона 1», номера точек, «+» на сторонах: " + tx.join(","));
    const drag = async (sel, from, to) => { const el = fr().querySelector(sel); el.dispatchEvent(mev("mousedown", from)); window.dispatchEvent(mev("mousemove", to)); window.dispatchEvent(mev("mouseup", to)); await wait(150); };
    await drag('[data-m="z:1"]', [0.55, 0.45], [0.75, 0.55]);
    ok(zp().length === 4 && near(zp()[2][0], 0.75) && near(zp()[2][1], 0.55), "«+» протянут — новая точка 3: " + JSON.stringify(zp()));
    await drag('[data-h="z:0"]', [0.1, 0.2], [0.15, 0.1]);
    ok(near(zp()[0][0], 0.15) && near(zp()[0][1], 0.1), "точка 1 протянута мышью: " + JSON.stringify(zp()[0]));
    ok(/Полигон, 4 точ/.test(box().querySelector(".dc-z-row.on")?.textContent || ""), "строка камеры: «Полигон, 4 точки»");
    const want = zp().map((p) => p.slice()), before = new Set(dets(find(zcam.id).n).map((d) => d.id));
    dc.rule.mode = "none"; dcStepGo(dcSteps().length - 1); await wait(120);
    [...box().querySelectorAll(".btn.pri")].find((b) => /^Создать/.test(b.textContent.trim())).click();
    ok(await until(() => dets(find(zcam.id).n).some((d) => !before.has(d.id)), 8000), "детектор с зоной создан");
    const zd = dets(find(zcam.id).n).find((d) => !before.has(d.id));
    const zs = zd ? (await API.get(`/units/${zd.id}`)).properties.zone : null;
    ok(zs?.shape === "polygon" && zs.points.length === 4 && zs.points.every((p, i) => near(p[0], want[i][0]) && near(p[1], want[i][1])), "сервер: zone — многоугольник с точками из редактора: " + JSON.stringify(zs));
  } else ok(true, "на этой странице мастер рисует зону прежним редактором: проверять нечего");

  dcDrop(); closeBulkModal(); localStorage.removeItem(KEY);
});
}
